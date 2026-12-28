// Window-free checks run everywhere. Only an explicitly opted-in hosted runner may touch the desktop.
import AppKit

@main
struct CoverTests {
    static func main() {
        checkLocalInput()
        checkPassThrough()
    }

    static func checkPassThrough() {
        let outside = CGPoint(x: 20, y: 20)
        let inside = CGPoint(x: -40, y: 20)
        let chord: CGEventFlags = [.maskControl, .maskAlternate, .maskCommand]
        var rules = CoverRules(rects: [CGRect(x: -120, y: 0, width: 120, height: 44)],
                               keys: [CoverShortcut(code: 47, flags: chord.rawValue)])
        func passes(_ type: CGEventType, _ point: CGPoint = .zero, button: Int64 = 0,
                    code: Int64 = 0, flags: CGEventFlags = [], pid: Int64 = 0) -> Bool {
            rules.decide(type, source: pid, ownPID: 12, point: point,
                         button: button, key: code, flags: flags).allow
        }
        precondition(!passes(.leftMouseDown, outside))
        precondition(!passes(.leftMouseDragged, inside))
        precondition(!passes(.leftMouseUp, inside))
        precondition(passes(.leftMouseDown, inside))
        precondition(!passes(.rightMouseUp, outside, button: 1))
        precondition(passes(.leftMouseDragged, outside))
        precondition(passes(.leftMouseUp, outside))
        precondition(!passes(.leftMouseDragged, inside))
        precondition(!passes(.scrollWheel, inside))
        precondition(passes(.mouseMoved, outside))
        precondition(!passes(.flagsChanged, code: 55, flags: .maskCommand))
        precondition(!passes(.keyDown, code: 47, flags: [.maskControl, .maskCommand]))
        precondition(!passes(.keyDown, code: 47, flags: chord.union(.maskShift)))
        precondition(passes(.keyDown, code: 47, flags: chord))
        precondition(passes(.keyUp, code: 47))
        precondition(!passes(.keyUp, code: 47))
        precondition(passes(.keyDown, code: 12, flags: [.maskControl, .maskCommand]))
        precondition(passes(.keyDown, code: 72))
        precondition(passes(.keyDown, pid: 12))
        precondition(passes(.leftMouseDown, outside, pid: 12))
        precondition(!passes(.keyDown, pid: 13))
        precondition(!passes(.leftMouseDown, outside, pid: 13))
        precondition(!passes(.leftMouseUp, outside, pid: 13))
        let remote = rules.decide(.keyDown, source: 12, ownPID: 12)
        precondition(remote.allow && remote.kind == nil)
        precondition(rules.decide(.mouseMoved, source: 13, ownPID: 12).kind == .move)
        precondition(rules.decide(.scrollWheel, source: 13, ownPID: 12).kind == .press)
    }

    static func checkLocalInput() {
        var limiter = LocalInputLimiter()
        precondition(limiter.accept(.move, at: 0))
        precondition(limiter.accept(.press, at: 1))
        precondition(!limiter.accept(.move, at: 999_999_999))
        precondition(!limiter.accept(.press, at: 1_000_000_000))
        precondition(limiter.accept(.move, at: 1_000_000_000))
        precondition(limiter.accept(.press, at: 1_000_000_001))
    }
}
