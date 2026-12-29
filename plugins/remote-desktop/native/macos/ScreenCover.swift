import AppKit
import ApplicationServices

struct CoverStatus: Encodable {
    var ok = false
    var displays: [CGDirectDisplayID] = []
    var inputBlocked = false
    var imageFailed = false
}

public typealias CoverCallback = @convention(c) (UnsafePointer<CChar>) -> Void

/// Host requests and display changes run in order, off the AppKit and event tap threads.
final class ScreenCover {
    static let shared = ScreenCover()
    // Used only on the main thread. Without a cover keep the original CFRunLoop.
    static var pumpEvents = false
    private let queue = DispatchQueue(label: "rd.screen-cover")
    private let isTrusted: () -> Bool
    private var settings: CoverSettings?
    private var observer: NSObjectProtocol?
    private var callback: CoverCallback?
    private var activity: CoverActivity?
    private var tap: CoverInputTap?
    private let artwork = CoverArtwork()
    private var offset = CGPoint.zero
    private var panels: [CGDirectDisplayID: CoverPanel] = [:]
    // Compare requested frames, never the temporary bounds of a window in the lock animation.
    private var frames: [CGDirectDisplayID: CGRect] = [:]

    init(isTrusted: @escaping () -> Bool = AXIsProcessTrusted) {
        self.isTrusted = isTrusted
    }

    func apply(_ request: CoverSettings?, callback: CoverCallback? = nil) -> CoverStatus {
        queue.sync {
            guard let request else { return remove() }
            self.callback = callback
            if observer == nil {
                observer = NotificationCenter.default.addObserver(
                    forName: NSApplication.didChangeScreenParametersNotification,
                    object: nil, queue: nil
                ) { [weak self] _ in self?.screensChanged() }
            }
            let result = show(request)
            if settings == nil { _ = remove() }
            return result
        }
    }

    private func screensChanged() {
        queue.async { [self] in
            guard let settings else { return }
            let state = show(settings)
            emit(["type": "rd.cover.state", "ok": state.ok, "displays": state.displays,
                  "inputBlocked": state.inputBlocked])
        }
    }

    private func emit(_ message: [String: Any]) {
        guard let callback, let data = try? JSONSerialization.data(withJSONObject: message),
              let line = String(data: data, encoding: .utf8) else { return }
        line.withCString { callback($0) }
    }

    private func configureInput(_ request: CoverSettings) -> CoverActivity {
        let reporter = activity ?? CoverActivity { [weak self] kind in
            self?.queue.async { [weak self] in
                guard let self, self.settings != nil else { return }
                self.emit(["type": "rd.localInput", "kind": kind.rawValue])
            }
        }
        activity = reporter
        if let tap {
            tap.update(request.rules)
        } else if isTrusted() {
            let candidate = CoverInputTap(rules: request.rules, activity: reporter)
            if candidate.start() { tap = candidate }
        }
        return reporter
    }

    @MainActor
    private func close(_ ids: [CGDirectDisplayID]) {
        var windows = Set<CGWindowID>()
        for id in ids {
            guard let panel = panels.removeValue(forKey: id) else { continue }
            frames[id] = nil
            if let number = CGWindowID(exactly: panel.windowNumber) { windows.insert(number) }
            panel.orderOut(nil)
            panel.close()
        }
        CoverFilters.shared.discard(windows)
    }

    // Core Graphics uses the top left of the primary screen, AppKit its bottom left.
    private static func appKitFrame(_ bounds: CGRect, primaryHeight: CGFloat) -> CGRect {
        CGRect(x: bounds.minX, y: primaryHeight - bounds.maxY, width: bounds.width, height: bounds.height)
    }

    static func screensMatch(active: CoverLock.Screens, appKit: CoverLock.Screens, primaryHeight: CGFloat,
                             online: (CGDirectDisplayID) -> Bool, mirrored: (CGDirectDisplayID) -> Bool) -> Bool {
        // Sleeping displays can remain in AppKit. Software mirrors share their source's panel.
        guard appKit.keys.allSatisfy(online) else { return false }
        return active.allSatisfy { id, bounds in
            mirrored(id) || appKit[id] == appKitFrame(bounds, primaryHeight: primaryHeight)
        }
    }

    private static func matchesActiveDisplays(_ frames: CoverLock.Screens) -> Bool {
        guard let active = CoverLock.activeDisplayBounds() else { return false }
        return screensMatch(active: active, appKit: frames, primaryHeight: CGDisplayBounds(CGMainDisplayID()).height,
                            online: { CGDisplayIsOnline($0) != 0 },
                            mirrored: { CGDisplayMirrorsDisplay($0) != kCGNullDirectDisplay })
    }

    private typealias Layout = (pixels: [CGDirectDisplayID: CGSize], windows: [CGDirectDisplayID: CGWindowID])

    @MainActor
    private func layout(until end: DispatchTime) -> Layout? {
        var screens: [CGDirectDisplayID: NSScreen] = [:]
        for screen in NSScreen.screens {
            guard let number = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber
            else { return nil }
            screens[number.uint32Value] = screen
        }
        guard !screens.isEmpty, Self.matchesActiveDisplays(screens.mapValues(\.frame)),
              DispatchTime.now() < end else { return nil }
        var pixels: [CGDirectDisplayID: CGSize] = [:]
        for (id, screen) in screens {
            let panel = panels[id] ?? CoverPanel(frame: screen.frame)
            panel.setFrame(screen.frame, display: true)
            panels[id] = panel
            frames[id] = screen.frame
            pixels[id] = screen.convertRectToBacking(screen.frame).size
        }
        close(panels.keys.filter { pixels[$0] == nil })
        return (pixels, panels.compactMapValues { CGWindowID(exactly: $0.windowNumber) })
    }

    private func waitForLayout(until end: DispatchTime) -> Layout? {
        // finishLaunching() can activate the helper and steal keyboard focus from its parent.
        DispatchQueue.main.sync { Self.pumpEvents = true }
        // Before the first event pump NSScreen can be stale. Let AppKit run between samples.
        while DispatchTime.now() < end {
            if let result = DispatchQueue.main.sync(execute: { layout(until: end) }) { return result }
            guard DispatchTime.now() + .milliseconds(10) < end else { break }
            Thread.sleep(forTimeInterval: 0.01)
        }
        return nil
    }

    private func show(_ request: CoverSettings) -> CoverStatus {
        let start = DispatchTime.now()
        // Leave room for the reply within the host's three-second timeout.
        let deadline = start + .milliseconds(2500)
        let previous = Set(panels.keys)
        guard let (pixels, windows) = waitForLayout(until: start + .seconds(1)) else {
            return CoverStatus(displays: panels.keys.sorted(), inputBlocked: tap != nil)
        }
        let ids = Set(windows.values)
        // A new input tap can take a second to start, followed by the fade.
        let filterDeadline = deadline - .milliseconds(tap == nil ? 1200 : 200)
        guard ids.count == pixels.count,
              CoverFilters.shared.prepare(ids, until: filterDeadline) else {
            DispatchQueue.main.sync { close(panels.keys.filter { !previous.contains($0) }) }
            return CoverStatus(displays: panels.keys.sorted(), inputBlocked: tap != nil)
        }

        artwork.load(request.image)
        var images: [CGDirectDisplayID: CGImage] = [:]
        for (id, size) in pixels { images[id] = artwork.image(for: size) }
        let reporter = configureInput(request)
        if request.clock?.time != settings?.clock?.time {
            let angle = CGFloat.random(in: 0..<(2 * .pi))
            offset = CGPoint(x: 12 * cos(angle), y: 12 * sin(angle))
        }
        let changed = settings?.image != request.image
        settings = request
        // Always leave a fully painted view below a new image until its fade finishes.
        var replacements: [CoverView] = []
        var incoming: [CoverPanel] = []
        DispatchQueue.main.sync {
            for (id, panel) in panels {
                panel.ignoresMouseEvents = tap != nil
                guard let root = panel.contentView else { continue }
                let old = root.subviews.last as? CoverView
                let view: CoverView
                if let old, !changed {
                    view = old
                } else {
                    view = CoverView(frame: root.bounds)
                    view.autoresizingMask = [.width, .height]
                    if old == nil {
                        incoming.append(panel)
                    } else {
                        view.alphaValue = 0
                        replacements.append(view)
                    }
                    root.addSubview(view)
                }
                view.image = images[id]
                view.clock = request.clock
                view.offset = offset
                view.hint = request.hint
                view.activity = reporter
                view.needsDisplay = true
                panel.displayIfNeeded()
            }
        }
        if !incoming.isEmpty || !replacements.isEmpty {
            fade { alpha in
                for panel in incoming { panel.alphaValue = alpha }
                for view in replacements { view.alphaValue = alpha }
            }
        }
        DispatchQueue.main.sync {
            for view in replacements {
                for old in view.superview?.subviews ?? [] where old !== view { old.removeFromSuperview() }
            }
        }
        let covered = drawn(windows, until: min(deadline, .now() + .seconds(2)))
        // A display may have appeared or changed size during the fade.
        let coveredFrames = frames.filter { covered.contains($0.key) }
        let ok = covered.count == pixels.count && Self.matchesActiveDisplays(coveredFrames)
        return CoverStatus(ok: ok, displays: covered, inputBlocked: tap != nil,
                           imageFailed: request.image != nil && images.count != pixels.count)
    }

    static func coveredDisplays(_ windows: [CGDirectDisplayID: CGWindowID], in list: [[String: Any]],
                                asleep: (CGDirectDisplayID) -> Bool) -> [CGDirectDisplayID] {
        let opaque = Set(list.compactMap { window -> CGWindowID? in
            guard let alpha = window[kCGWindowAlpha as String] as? Double, alpha >= 0.99 else { return nil }
            return window[kCGWindowNumber as String] as? CGWindowID
        })
        // A sleeping display shows nothing and may omit its panel from the list.
        return windows.filter { opaque.contains($0.value) || asleep($0.key) }.keys.sorted()
    }

    /// AppKit can report the final alpha before WindowServer draws the panel.
    private func drawn(_ windows: [CGDirectDisplayID: CGWindowID], until end: DispatchTime) -> [CGDirectDisplayID] {
        var covered: [CGDirectDisplayID] = []
        while DispatchTime.now() < end {
            // Bound the lookup itself. A late reply only updates its own snapshot.
            var snapshot: [CGDirectDisplayID] = []
            let query = DispatchWorkItem {
                snapshot = autoreleasepool {
                    let list = CGWindowListCopyWindowInfo(.optionOnScreenOnly, kCGNullWindowID)
                        as? [[String: Any]] ?? []
                    return Self.coveredDisplays(windows, in: list, asleep: { CGDisplayIsAsleep($0) != 0 })
                }
            }
            DispatchQueue.global(qos: .userInitiated).async(execute: query)
            guard query.wait(timeout: end) == .success, DispatchTime.now() < end else { break }
            covered = snapshot
            if covered.count == windows.count { break }
            Thread.sleep(forTimeInterval: 0.005)
        }
        return covered
    }

    /// The last frame is committed on the main thread before returning the stdio result.
    private func fade(_ draw: @MainActor (CGFloat) -> Void) {
        let reduce = DispatchQueue.main.sync { NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }
        let start = ProcessInfo.processInfo.systemUptime
        while true {
            let elapsed = ProcessInfo.processInfo.systemUptime - start
            let alpha = reduce ? 1 : min(1, elapsed / 0.16)
            DispatchQueue.main.sync {
                draw(alpha)
                CATransaction.flush()
            }
            if alpha >= 1 { return }
            Thread.sleep(forTimeInterval: 1.0 / 120)
        }
    }

    // Screen notifications normally run on the cover queue, which is busy removing
    // the cover. Reuse the painted artwork without decoding, fading or rearming input.
    @MainActor
    private func refit(_ screens: CoverLock.Screens, until end: DispatchTime) -> Set<CGWindowID>? {
        guard DispatchTime.now() < end, let primary = screens[CGMainDisplayID()],
              let source = panels.values.compactMap({ $0.contentView?.subviews.last as? CoverView }).first
        else { return nil }
        for (id, bounds) in screens {
            let frame = Self.appKitFrame(bounds, primaryHeight: primary.height)
            guard DispatchTime.now() < end else { return nil }
            if frames[id] == frame { continue }
            let panel = panels[id] ?? CoverPanel(frame: frame)
            if panels[id] == nil {
                panels[id] = panel
                guard let root = panel.contentView else { return nil }
                let view = CoverView(frame: root.bounds)
                view.autoresizingMask = [.width, .height]
                view.image = source.image
                view.clock = source.clock
                view.hint = source.hint
                view.offset = source.offset
                view.activity = source.activity
                root.addSubview(view)
            } else {
                panel.setFrame(frame, display: true)
            }
            frames[id] = frame
            panel.displayIfNeeded()
            panel.alphaValue = 1
        }
        close(panels.keys.filter { screens[$0] == nil })
        return Set(panels.values.compactMap { CGWindowID(exactly: $0.windowNumber) })
    }

    private func remove() -> CoverStatus {
        if let observer { NotificationCenter.default.removeObserver(observer) }
        observer = nil
        func releaseInput() {
            tap?.stop()
            tap = nil
        }
        func closePanels() {
            DispatchQueue.main.sync {
                close(Array(panels.keys))
                Self.pumpEvents = false
            }
        }
        if panels.isEmpty {
            releaseInput()
            closePanels()
        } else {
            CoverLock.remove(reflow: { [self] screens, end in
                guard let ids = DispatchQueue.main.sync(execute: { self.refit(screens, until: end) }),
                      ids.count == screens.count else { return false }
                return CoverFilters.shared.prepare(ids, until: end)
            }, releaseInput: releaseInput, fade: {
                fade { progress in
                    for panel in self.panels.values { panel.alphaValue = 1 - progress }
                }
            }, close: closePanels)
        }
        settings = nil
        callback = nil
        activity = nil
        artwork.load(nil)
        return CoverStatus(ok: true)
    }
}

@_cdecl("kettu_rd_macos_cover")
public func kettu_rd_macos_cover(_ json: UnsafePointer<CChar>?,
                                 _ callback: CoverCallback?) -> UnsafeMutablePointer<CChar>? {
    let request: CoverSettings?
    if let json {
        let data = Data(bytes: json, count: strlen(json))
        guard let parsed = try? JSONDecoder().decode(CoverSettings.self, from: data) else { return nil }
        request = parsed
    } else {
        request = nil
    }
    let result = ScreenCover.shared.apply(request, callback: callback)
    guard let data = try? JSONEncoder().encode(result) else { return nil }
    return strdup(String(decoding: data, as: UTF8.self))
}
