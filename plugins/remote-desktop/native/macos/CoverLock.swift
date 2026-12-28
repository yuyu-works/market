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
        if isLocked() { return }
        let path = "/System/Library/PrivateFrameworks/login.framework/Versions/Current/login"
        if let handle = dlopen(path, RTLD_LAZY) {
            defer { dlclose(handle) }
            if let address = dlsym(handle, "SACLockScreenImmediate") {
                let request = unsafeBitCast(address, to: (@convention(c) () -> Int32).self)
                for _ in 0..<2 {
                    _ = request()
                    let end = DispatchTime.now() + .seconds(3)
                    repeat {
                        if isLocked() { return }
                        Thread.sleep(forTimeInterval: 0.1)
                    } while DispatchTime.now() < end
                    if isLocked() { return }
                }
            }
        }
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
