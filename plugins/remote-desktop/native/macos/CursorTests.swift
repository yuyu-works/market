// Run with KettuRDBridge.swift as a standalone executable. No window or input is needed.
import AppKit

@main
struct CursorTests {
    static func main() {
        var failures = 0
        func check(_ condition: Bool, _ message: String) {
            if !condition {
                print("FAIL: \(message)")
                failures += 1
            }
        }

        var cases: [(NSCursor, UInt8)] = [
            (.arrow, 0), (.iBeam, 1), (.iBeamCursorForVerticalLayout, 1),
            (.pointingHand, 2), (.crosshair, 3),
            (.resizeLeft, 4), (.resizeRight, 4), (.resizeLeftRight, 4),
            (.resizeUp, 5), (.resizeDown, 5), (.resizeUpDown, 5)
        ]
        if #available(macOS 15, *) {
            cases += [(.columnResize, 4), (.columnResize(directions: .left), 4),
                      (.columnResize(directions: .right), 4), (.rowResize, 5),
                      (.rowResize(directions: .up), 5), (.rowResize(directions: .down), 5)]
            for direction: NSCursor.FrameResizeDirection.Set in [.inward, .outward, [.inward, .outward]] {
                for edge: NSCursor.FrameResizePosition in [.left, .right, .top, .bottom] {
                    let shape: UInt8 = edge == .left || edge == .right ? 4 : 5
                    cases.append((.frameResize(position: edge, directions: direction), shape))
                }
            }
        }

        let matcher = CursorMatcher()
        for (index, entry) in cases.enumerated() {
            let (original, shape) = entry
            let image = original.image.copy() as! NSImage
            let copy = NSCursor(image: image, hotSpot: original.hotSpot)
            check(copy !== original && matcher.read(copy).standard == shape,
                  "copy \(index) should match shape \(shape)")
            let blank = NSImage(size: original.image.size, flipped: false) { _ in true }
            check(matcher.read(NSCursor(image: blank, hotSpot: original.hotSpot)).standard == nil,
                  "different pixels matched shape \(shape)")
            let offset = NSPoint(x: original.hotSpot.x + 1, y: original.hotSpot.y)
            check(matcher.read(NSCursor(image: original.image, hotSpot: offset)).standard == nil,
                  "different hotspot matched shape \(shape)")
        }
        let missing = matcher.read(nil)
        check(missing.visible && missing.standard == 0, "missing system cursor must be a visible arrow")
        print("\(cases.count) system cursors, \(failures) failures")
        if failures > 0 { exit(1) }
    }
}
