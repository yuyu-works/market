// Window-free checks run everywhere. Only an explicitly opted-in hosted runner may touch the desktop.
import AppKit

@main
struct CoverTests {
    static func main() {
        checkLocalInput()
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
