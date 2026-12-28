import Foundation
import IOKit

enum CoverLock {
    static func isLocked() -> Bool {
        let root = IORegistryGetRootEntry(kIOMainPortDefault)
        guard root != IO_OBJECT_NULL else { return false }
        defer { IOObjectRelease(root) }
        let value = IORegistryEntryCreateCFProperty(root, "IOConsoleLocked" as CFString, nil, 0)
        return (value?.takeRetainedValue() as? NSNumber)?.boolValue == true
    }

    // Run on a blocking worker. The main loop keeps the panels and input tap alive throughout.
    static func lock() {
        retry(isLocked: isLocked, request: requestLock, sleepDisplay: sleepDisplay,
              now: { ProcessInfo.processInfo.systemUptime }, wait: Thread.sleep(forTimeInterval:))
    }

    private static func requestLock() -> Bool {
        let path = "/System/Library/PrivateFrameworks/login.framework/Versions/Current/login"
        guard let handle = dlopen(path, RTLD_LAZY) else { return false }
        defer { dlclose(handle) }
        guard let address = dlsym(handle, "SACLockScreenImmediate") else { return false }
        let request = unsafeBitCast(address, to: (@convention(c) () -> Int32).self)
        _ = request()
        return true
    }

    static func retry(isLocked: () -> Bool, request: () -> Bool, sleepDisplay: () -> Void,
                      now: () -> TimeInterval, wait: (TimeInterval) -> Void) {
        // The host reserves the last second of its ten-second deadline for teardown.
        let deadline = now() + 9
        func poll(for seconds: TimeInterval) -> Bool {
            let end = min(deadline, now() + seconds)
            while !isLocked() {
                let remaining = end - now()
                if remaining <= 0 { return false }
                wait(min(0.1, remaining))
            }
            return true
        }

        if isLocked() { return }
        for _ in 0..<2 {
            guard now() < deadline, request() else { break }
            if poll(for: 3) { return }
        }
        // Display sleep alone does not confirm a lock. Keep trying both until confirmed.
        while now() < deadline {
            sleepDisplay()
            if poll(for: 0.5) || now() >= deadline { return }
            _ = request()
            if poll(for: 0.5) { return }
        }
    }

    private static func sleepDisplay() {
        let sleep = Process()
        sleep.executableURL = URL(fileURLWithPath: "/usr/bin/pmset")
        sleep.arguments = ["displaysleepnow"]
        do {
            try sleep.run()
            sleep.waitUntilExit()
        } catch {
            // The caller must still release the desktop if display sleep is unavailable.
        }
    }
}

@_cdecl("kettu_rd_macos_lock_screen")
public func kettu_rd_macos_lock_screen() {
    CoverLock.lock()
}
