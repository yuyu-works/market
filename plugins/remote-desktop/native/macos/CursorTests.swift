// Run with KettuRDBridge.swift as a standalone executable. No window or input is needed.
import AppKit

@main
struct CursorTests {
    static func main() {
        kettu_rd_macos_init_main_thread()
        defer { kettu_rd_macos_stop_main_loop() }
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
            let image = original.image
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
        var customCases: [(NSCursor, UInt8)] = [(.openHand, 2), (.closedHand, 2), (.operationNotAllowed, 0)]
        if #available(macOS 15, *) {
            customCases += [(.zoomIn, 0), (.zoomOut, 0),
                            (.frameResize(position: .topLeft, directions: [.inward, .outward]), 4)]
        }
        for (cursor, fallback) in customCases {
            let result = matcher.read(cursor)
            check(result.standard == nil && result.shape == fallback, "custom shape fallback")
            var sizes: [Int] = []
            result.offerImage { w, h, x, y, png in
                guard let rep = NSBitmapImageRep(data: png) else { return false }
                check(x < w && y < h, "hotspot out of bounds")
                check(Int(w) == Int(cursor.image.size.width.rounded()), "width is in points")
                sizes.append(rep.pixelsWide / Int(w))
                return sizes.count == 2
            }
            check(sizes == [2, 1], "retry at 1x if the 2x PNG does not fit")
        }
        matcher.read(.iBeam).offerImage { _, _, _, _, _ in
            check(false, "standard cursor must not offer an image")
            return false
        }
        let missing = matcher.read(nil)
        check(missing.visible && missing.standard == 0, "missing system cursor must be a visible arrow")
        print("\(cases.count) system cursors, \(failures) failures")
        if failures > 0 { exit(1) }
    }
}
