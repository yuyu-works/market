//! Destructive desktop tests are opt-in, on a disposable hosted Windows runner only.
use super::*;
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc as channel;
use std::thread;
use windows::core::w;
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::UI::WindowsAndMessaging::*;

fn input_pair() {
    let (down, up) = mouse_button_inputs(MouseButton::Left);
    let events = [
        key_input(0x77, 0, KEYBD_EVENT_FLAGS(0)),
        key_input(0x77, 0, KEYEVENTF_KEYUP),
        down,
        up,
    ];
    assert_eq!(unsafe { SendInput(&events, size_of::<INPUT>() as i32) }, 4);
}

fn child() {
    let backend = WindowsBackend::new();
    let (tx, _rx) = mpsc::unbounded_channel();
    backend.subscribe_cover_events(tx);
    for line in std::io::stdin().lock().lines() {
        let line = line.unwrap();
        match line.as_str() {
            "send" => {
                input_pair();
                for _ in 0..50 {
                    if cover::input::VIEWER_CLICK.load(Ordering::Relaxed) {
                        break;
                    }
                    thread::sleep(Duration::from_millis(10));
                }
                assert!(
                    cover::input::VIEWER_CLICK.load(Ordering::Relaxed),
                    "mouse hook did not recognize viewer tag"
                );
            }
            "off" => assert!(backend.uncover_screen().state.ok),
            _ => {
                let req = serde_json::from_str(&line).unwrap();
                let result = backend.cover_screen(&req);
                assert!(result.state.ok && result.state.input_blocked);
                assert_eq!(result.image_failed, line.contains("missing"));
                assert_eq!(result.state.displays.len(), backend.list_displays().len());
            }
        }
        println!("done");
    }
}

struct Helper(Child);
impl Drop for Helper {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn bmp(name: &str, color: [u8; 4]) -> String {
    let path = std::env::temp_dir().join(format!("rd-{name}.bmp"));
    let mut bytes = vec![0; 54];
    bytes[0..2].copy_from_slice(b"BM");
    for (at, v) in [
        (2, 58u32),
        (10, 54),
        (14, 40),
        (18, 1),
        (22, 1),
        (26, 0x00200001),
        (34, 4),
    ] {
        bytes[at..at + 4].copy_from_slice(&v.to_le_bytes());
    }
    bytes.extend(color);
    std::fs::write(&path, bytes).unwrap();
    path.to_str().unwrap().to_owned()
}

struct Scene {
    hwnd: HWND,
    dup: Option<DxgiDupSession>,
    blue: bool,
    pulse: bool,
    input: [usize; 2],
}

impl Scene {
    unsafe fn tick(&mut self, checking: bool) -> bool {
        let mut msg = MSG::default();
        while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
            if msg.hwnd == self.hwnd {
                match msg.message {
                    WM_KEYDOWN => self.input[0] += 1,
                    WM_LBUTTONDOWN => self.input[1] += 1,
                    _ => {}
                }
            }
            DispatchMessageW(&msg);
        }
        self.pulse = !self.pulse;
        let shade = if self.pulse { 255 } else { 220 };
        let brush = CreateSolidBrush(COLORREF(if self.blue { shade << 16 } else { shade << 8 }));
        let dc = GetDC(self.hwnd);
        let mut rect = RECT::default();
        GetClientRect(self.hwnd, &mut rect).unwrap();
        FillRect(dc, &rect, brush);
        let _ = ReleaseDC(self.hwnd, dc);
        let _ = DeleteObject(brush);
        let _ = GdiFlush();
        let Some(dup) = &mut self.dup else {
            thread::sleep(Duration::from_millis(12));
            return true;
        };
        let Some(frame) = dup
            .capture_once(30, 640, 400, capture_clock_us(), Instant::now())
            .unwrap()
            .frame
        else {
            return false;
        };
        frame
            .with_bgra(|data, stride| {
                let i = frame.height as usize / 2 * stride + frame.width as usize / 2 * 4;
                let [b, g, r] = [data[i], data[i + 1], data[i + 2]];
                let valid = r < 40 && b.max(g) > 170;
                assert!(
                    !checking || valid,
                    "cover, black or unexpected pixels in desktop duplication"
                );
                valid && (b > g) == self.blue
            })
            .unwrap()
    }

    unsafe fn settle(&mut self, checking: bool) {
        let until = Instant::now() + Duration::from_secs(4);
        let mut matched = 0;
        while matched < 3 {
            assert!(Instant::now() < until, "desktop stopped updating");
            matched += self.tick(checking) as usize;
        }
    }
}

unsafe fn check_panels(pid: u32, foreground: HWND) {
    assert_eq!(GetForegroundWindow(), foreground);
    let mut expected = enumerate_dxgi_displays();
    for hwnd in cover::windows_in_order() {
        let mut owner = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut owner));
        if owner != pid || !IsWindowVisible(hwnd).as_bool() {
            continue;
        }
        let style = WINDOW_EX_STYLE(GetWindowLongW(hwnd, GWL_EXSTYLE) as u32);
        assert!(style.contains(
            WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT | WS_EX_LAYERED
        ));
        assert!(!style.contains(WS_EX_APPWINDOW));
        let mut opacity = 0;
        GetLayeredWindowAttributes(hwnd, None, Some(&mut opacity), None).unwrap();
        assert_eq!(opacity, 255);
        let mut rect = RECT::default();
        GetWindowRect(hwnd, &mut rect).unwrap();
        expected.remove(
            expected
                .iter()
                .position(|d| d.rect == rect)
                .expect("unexpected panel bounds"),
        );
    }
    assert!(expected.is_empty());
}

#[test]
fn live_windows_cover() {
    for (name, value) in [
        ("KETTU_RD_LIVE_COVER", "1"),
        ("GITHUB_ACTIONS", "true"),
        ("RUNNER_ENVIRONMENT", "github-hosted"),
    ] {
        if std::env::var(name).as_deref() != Ok(value) {
            println!("SKIP live Windows cover (requires an opted-in hosted runner)");
            return;
        }
    }
    if std::env::var_os("RD_COVER_CHILD").is_some() {
        child();
        return;
    }
    unsafe {
        run();
    }
}

unsafe fn run() {
    let _ = SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    let displays = enumerate_dxgi_displays();
    let Some(d) = displays.first() else {
        println!("::warning::SKIP live Windows cover: no attached desktop");
        return;
    };
    let dup = match DxgiDupSession::open(d.info.id, false) {
        Ok(dup) => Some(dup),
        Err(err) => {
            println!("::warning::SKIP desktop duplication, fades and restart: {err}");
            None
        }
    };
    let x = (d.rect.left + d.rect.right) / 2;
    let y = (d.rect.top + d.rect.bottom) / 2;
    unsafe extern "system" fn scene_proc(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
        DefWindowProcW(hwnd, msg, w, l)
    }
    let instance = windows::Win32::System::LibraryLoader::GetModuleHandleW(None).unwrap();
    let name = w!("RemoteDesktopCoverScene");
    assert_ne!(
        RegisterClassW(&WNDCLASSW {
            lpfnWndProc: Some(scene_proc),
            lpszClassName: name,
            hInstance: instance.into(),
            ..Default::default()
        }),
        0
    );
    let hwnd = CreateWindowExW(
        WINDOW_EX_STYLE(0),
        name,
        w!("RD test"),
        WS_POPUP | WS_VISIBLE,
        x - 160,
        y - 120,
        320,
        240,
        None,
        None,
        instance,
        None,
    )
    .unwrap();
    let _ = SetForegroundWindow(hwnd);
    SetCursorPos(x + 60, y + 40).unwrap();
    let mut scene = Scene {
        hwnd,
        dup,
        blue: false,
        pulse: false,
        input: [0; 2],
    };
    scene.settle(false);
    assert_eq!(GetForegroundWindow(), hwnd);
    input_pair();
    scene.settle(true);
    assert_eq!(
        scene.input,
        [1, 1],
        "test window must receive baseline input"
    );
    let mut helper = Helper(
        Command::new(std::env::current_exe().unwrap())
            .args([
                "--nocapture",
                "--exact",
                "platform::windows::live::live_windows_cover",
            ])
            .env("RD_COVER_CHILD", "1")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap(),
    );
    let pid = helper.0.id();
    let stdout = helper.0.stdout.take().unwrap();
    let (tx, rx) = channel::channel();
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if line.ends_with("done") && tx.send(()).is_err() {
                break;
            }
        }
    });
    let mut command = |scene: &mut Scene, line: &str| {
        writeln!(helper.0.stdin.as_mut().unwrap(), "{line}").unwrap();
        let until = Instant::now() + Duration::from_secs(10);
        loop {
            scene.tick(true);
            match rx.try_recv() {
                Ok(()) => break,
                Err(channel::TryRecvError::Disconnected) => panic!("cover child stopped"),
                _ => assert!(Instant::now() < until, "cover command timed out"),
            }
        }
        scene.settle(true);
    };
    let red = bmp("red", [0, 0, 255, 255]);
    let white = bmp("white", [255; 4]);
    let image = |path: &str| serde_json::json!({"on":true,"image":path}).to_string();
    command(&mut scene, &image(&red));
    check_panels(pid, hwnd);
    scene.blue = true;
    scene.settle(true);
    command(&mut scene, &image(&white));
    if scene.dup.take().is_some() {
        scene.dup = Some(DxgiDupSession::open(d.info.id, false).unwrap());
        scene.settle(true);
    }
    command(&mut scene, "off");
    scene.blue = false;
    scene.settle(true);
    if scene.dup.is_some() {
        println!("Verified desktop duplication, changing colors, replacement, restart and removal");
    }
    command(&mut scene, &image("missing"));
    input_pair();
    scene.settle(true);
    assert_eq!(
        scene.input,
        [1, 1],
        "other-process input reached the desktop"
    );
    check_panels(pid, hwnd);
    let mut point = POINT::default();
    GetCursorPos(&mut point).unwrap();
    let mut bounds = RECT::default();
    GetWindowRect(hwnd, &mut bounds).unwrap();
    assert!(
        point.x >= bounds.left
            && point.x < bounds.right
            && point.y >= bounds.top
            && point.y < bounds.bottom,
        "cursor left the input test window"
    );
    command(&mut scene, "send");
    assert_eq!(
        scene.input,
        [2, 2],
        "viewer input did not reach the desktop"
    );
    helper.0.kill().unwrap();
    helper.0.wait().unwrap();
    input_pair();
    scene.settle(true);
    assert_eq!(scene.input, [3, 3], "input failed to recover");
    println!("Verified panel bounds, styles, focus, input sources and forced termination recovery");
    drop(scene);
    DestroyWindow(hwnd).unwrap();
    for file in [red, white] {
        let _ = std::fs::remove_file(file);
    }
    // Last: locking the session can take away the runner's interactive desktop.
    let mut app = Helper(
        Command::new(std::env::var_os("KETTU_RD_BIN").unwrap())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap(),
    );
    let mut stdin = app.0.stdin.take().unwrap();
    writeln!(
        stdin,
        "{}",
        r#"{"type":"rd.cover","id":1,"on":true,"lockIfHostGone":true}"#
    )
    .unwrap();
    let mut line = String::new();
    BufReader::new(app.0.stdout.take().unwrap())
        .read_line(&mut line)
        .unwrap();
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(&line).unwrap()["ok"],
        true
    );
    let start = Instant::now();
    drop(stdin);
    while app.0.try_wait().unwrap().is_none() {
        assert!(start.elapsed() < Duration::from_millis(10500));
        thread::sleep(Duration::from_millis(20));
    }
    assert!(app.0.wait().unwrap().success());
    if windows_saver::session_locked() == Some(true) {
        println!("Verified session locked after EOF");
    } else {
        println!("::warning::Session lock unconfirmed, verify on a physical PC");
    }
}
