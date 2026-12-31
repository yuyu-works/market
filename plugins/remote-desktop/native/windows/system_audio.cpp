// Shared-mode WASAPI loopback. The output tap lives entirely on the capture worker.
#define NOMINMAX
#include <windows.h>
#include <audioclient.h>
#include <audioclientactivationparams.h>
#include <mmdeviceapi.h>
#include <tlhelp32.h>
#include <wrl.h>
#include <vector>

using namespace Microsoft::WRL;
using OutputCallback = int (*)(void*, const float*, UINT32, UINT64);

namespace {
DWORD parentPid() {
    const HANDLE snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snapshot == INVALID_HANDLE_VALUE) return 0;
    PROCESSENTRY32 entry{};
    entry.dwSize = sizeof(entry);
    DWORD parent = 0;
    for (BOOL ok = Process32First(snapshot, &entry); ok; ok = Process32Next(snapshot, &entry)) {
        if (entry.th32ProcessID == GetCurrentProcessId()) {
            parent = entry.th32ParentProcessID;
            break;
        }
    }
    CloseHandle(snapshot);
    return parent;
}

class Activation final : public RuntimeClass<RuntimeClassFlags<ClassicCom>,
        IActivateAudioInterfaceCompletionHandler, FtmBase> {
public:
    HANDLE done = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    ComPtr<IAudioClient> client;
    HRESULT result = E_FAIL;
    ~Activation() { if (done) CloseHandle(done); }

    HRESULT STDMETHODCALLTYPE ActivateCompleted(IActivateAudioInterfaceAsyncOperation* op) override {
        ComPtr<IUnknown> object;
        HRESULT status = E_FAIL;
        result = op->GetActivateResult(&status, &object);
        if (SUCCEEDED(result)) result = status;
        if (SUCCEEDED(result)) result = object.As(&client);
        SetEvent(done);
        return S_OK;
    }
};

HRESULT excludingApp(ComPtr<IAudioClient>& client, void* ctx, OutputCallback send) {
    AUDIOCLIENT_ACTIVATION_PARAMS params{};
    params.ActivationType = AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK;
    params.ProcessLoopbackParams.ProcessLoopbackMode = PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE;
    params.ProcessLoopbackParams.TargetProcessId = parentPid();
    if (!params.ProcessLoopbackParams.TargetProcessId) return E_FAIL;
    PROPVARIANT prop{};
    prop.vt = VT_BLOB;
    prop.blob.cbSize = sizeof(params);
    prop.blob.pBlobData = reinterpret_cast<BYTE*>(&params);
    auto handler = Make<Activation>();
    if (!handler || !handler->done) return E_FAIL;
    ComPtr<IActivateAudioInterfaceAsyncOperation> op;
    auto hr = ActivateAudioInterfaceAsync(VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK,
        __uuidof(IAudioClient), &prop, handler.Get(), &op);
    if (FAILED(hr)) return hr;
    for (int i = 0; i < 400; ++i) {
        if (!send(ctx, nullptr, 0, 0)) return E_ABORT;
        if (WaitForSingleObject(handler->done, 10) == WAIT_OBJECT_0) {
            client = handler->client;
            return handler->result;
        }
    }
    return E_FAIL;
}

int failure(HRESULT hr) {
    return hr == E_ACCESSDENIED ? 2 : 3;
}

int run(void* ctx, OutputCallback send) {
    ComPtr<IMMDeviceEnumerator> devices;
    auto hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL,
                               IID_PPV_ARGS(&devices));
    if (FAILED(hr)) return failure(hr);
    ComPtr<IMMDevice> output;
    hr = devices->GetDefaultAudioEndpoint(eRender, eConsole, &output);
    if (FAILED(hr)) return hr == E_ACCESSDENIED ? 2 : 1;

    ComPtr<IAudioClient> client;
    // Process loopback is available from build 20348. Never fall back on access errors.
    using GetVersionFn = LONG (WINAPI*)(OSVERSIONINFOW*);
    auto version = reinterpret_cast<GetVersionFn>(
        GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "RtlGetVersion"));
    OSVERSIONINFOW os{};
    os.dwOSVersionInfoSize = sizeof(os);
    if (!version || version(&os) != 0) return 3;
    const bool process = os.dwBuildNumber >= 20348;
    if (process) {
        hr = excludingApp(client, ctx, send);
    } else {
        hr = output->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr,
                              reinterpret_cast<void**>(client.GetAddressOf()));
    }
    if (FAILED(hr)) return failure(hr);
    WAVEFORMATEX fmt{WAVE_FORMAT_PCM, 2, 48000, 192000, 4, 16, 0};
    DWORD flags = AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM;
    hr = client->Initialize(AUDCLNT_SHAREMODE_SHARED, flags, 200000, 0, &fmt, nullptr);
    if (FAILED(hr)) return failure(hr);
    ComPtr<IAudioCaptureClient> capture;
    hr = client->GetService(IID_PPV_ARGS(&capture));
    if (FAILED(hr)) return failure(hr);
    hr = client->Start();
    if (FAILED(hr)) return failure(hr);
    std::vector<float> pcm;
    while (send(ctx, nullptr, 0, 0)) {
        UINT32 frames = 0;
        hr = capture->GetNextPacketSize(&frames);
        if (FAILED(hr)) break;
        if (!frames) { Sleep(3); continue; }
        BYTE* data = nullptr;
        DWORD status = 0;
        hr = capture->GetBuffer(&data, &frames, &status, nullptr, nullptr);
        if (FAILED(hr)) break;
        pcm.assign(frames * 2, 0.f);
        if (data && !(status & AUDCLNT_BUFFERFLAGS_SILENT)) {
            auto* samples = reinterpret_cast<const short*>(data);
            for (size_t i = 0; i < pcm.size(); ++i) pcm[i] = samples[i] / 32768.f;
        }
        hr = capture->ReleaseBuffer(frames);
        if (FAILED(hr) || !send(ctx, pcm.data(), frames, frames * 1000000ULL / 48000)) break;
    }
    client->Stop();
    return FAILED(hr) ? failure(hr) : 0;
}
}

extern "C" int rd_audio_available() { return 1; }

extern "C" int rd_audio_run(void* ctx, OutputCallback send) {
    auto hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    if (FAILED(hr)) return failure(hr);
    auto result = run(ctx, send);
    CoUninitialize();
    return result;
}
