import CoreGraphics
import Foundation

enum LocalInputKind: String {
    case move, press
}

struct LocalInputLimiter {
    private var last: [LocalInputKind: UInt64] = [:]

    mutating func accept(_ kind: LocalInputKind, at now: UInt64) -> Bool {
        if let previous = last[kind], now &- previous < 1_000_000_000 { return false }
        last[kind] = now
        return true
    }
}

/// Shared between the tap thread and the panels' fallback click handlers.
final class CoverActivity {
    private let lock = NSLock()
    private var limiter = LocalInputLimiter()
    private let send: (LocalInputKind) -> Void

    init(send: @escaping (LocalInputKind) -> Void) {
        self.send = send
    }

    func observed(_ kind: LocalInputKind) {
        lock.lock()
        let accepted = limiter.accept(kind, at: DispatchTime.now().uptimeNanoseconds)
        lock.unlock()
        if accepted { send(kind) }
    }
}
