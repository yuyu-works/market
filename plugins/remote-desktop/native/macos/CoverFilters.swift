import Foundation
import ScreenCaptureKit

/// Registration and the snapshot for a filter change share a lock. A racing stream either
/// participates in that change or starts with the new exclusions, even on a capture retry.
final class CoverFilters {
    static let shared = CoverFilters()
    private let lock = NSLock()
    private let streams = NSMapTable<SCStream, NSNumber>.weakToStrongObjects()
    private var excluded = Set<CGWindowID>()
    private let updates = DispatchGroup()

    func makeStream(content: SCShareableContent, display: SCDisplay,
                    config: SCStreamConfiguration, delegate: SCStreamDelegate) -> SCStream? {
        lock.lock()
        defer { lock.unlock() }
        let windows = content.windows.filter { excluded.contains($0.windowID) }
        guard windows.count == excluded.count else { return nil }
        let filter = SCContentFilter(display: display, excludingWindows: windows)
        let stream = SCStream(filter: filter, configuration: config, delegate: delegate)
        streams.setObject(NSNumber(value: display.displayID), forKey: stream)
        return stream
    }

    func remove(_ stream: SCStream) {
        lock.lock()
        streams.removeObject(forKey: stream)
        lock.unlock()
    }

    /// Only the serial cover queue changes the exclusion set. Removing a hidden panel does
    /// not require another round trip. WindowServer retires its ID with the window.
    func discard(_ windows: Set<CGWindowID>) {
        lock.lock()
        excluded.subtract(windows)
        lock.unlock()
    }

    func prepare(_ ids: Set<CGWindowID>) -> Bool {
        lock.lock()
        let added = ids.subtracting(excluded)
        if added.isEmpty { lock.unlock(); return true }
        // A late completion of a timed-out update must never undo a newer filter.
        guard updates.wait(timeout: .now()) == .success else { lock.unlock(); return false }
        excluded = ids
        let active = streams.dictionaryRepresentation() as? [SCStream: NSNumber]
        lock.unlock()
        guard let active else {
            discard(added)
            return false
        }
        if active.isEmpty { return true }

        guard let content = shareableContent(including: ids) else {
            discard(added)
            return false
        }
        let windows = content.windows.filter { ids.contains($0.windowID) }
        let result = UpdateResult()
        for (stream, id) in active {
            guard let display = content.displays.first(where: { $0.displayID == id.uint32Value }) else {
                result.fail()
                continue
            }
            updates.enter()
            stream.updateContentFilter(SCContentFilter(display: display, excludingWindows: windows)) {
                [updates] error in
                if error != nil { result.fail() }
                updates.leave()
            }
        }
        guard updates.wait(timeout: .now() + .seconds(2)) == .success, result.ok else {
            discard(added)
            return false
        }
        return true
    }

    private final class UpdateResult {
        private let lock = NSLock()
        private var success = true
        func fail() { lock.lock(); success = false; lock.unlock() }
        var ok: Bool { lock.lock(); defer { lock.unlock() }; return success }
    }

    private func shareableContent(including ids: Set<CGWindowID>) -> SCShareableContent? {
        let end = DispatchTime.now() + .seconds(1)
        repeat {
            let done = DispatchSemaphore(value: 0)
            var snapshot: SCShareableContent?
            SCShareableContent.getExcludingDesktopWindows(false, onScreenWindowsOnly: false) { content, _ in
                snapshot = content
                done.signal()
            }
            guard done.wait(timeout: end) == .success else { return nil }
            if let snapshot, ids.isSubset(of: snapshot.windows.map(\.windowID)) { return snapshot }
            Thread.sleep(forTimeInterval: 0.02)
        } while DispatchTime.now() < end
        return nil
    }
}
