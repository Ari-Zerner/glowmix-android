// Lumisong for Mac: a window showing the live Lumisong page, fed with everything the Mac plays.
// Sound comes from a Core Audio process tap (macOS 14.2+, "System Audio Recording Only" permission, asked once),
// so there's no share window. The page reads it as GlowMac.wave: the latest 1024 samples, mono, 8-bit, base64.
import Cocoa
import WebKit
import CoreAudio
import AudioToolbox

let PAGE = URL(string: "https://app.arizerner.com/lumisong/")!
let N = 1024

// ---------- system audio ----------
final class SystemAudio {
    private var tapID = AudioObjectID(kAudioObjectUnknown)
    private var aggID = AudioObjectID(kAudioObjectUnknown)
    private var procID: AudioDeviceIOProcID?
    private let ringSize = 8192
    private let ring: UnsafeMutablePointer<Float>
    private var writePos = 0   // written on the audio thread; a torn read only smudges one frame
    private(set) var running = false
    var failure: String?

    init() { ring = .allocate(capacity: ringSize); ring.initialize(repeating: 0, count: ringSize) }

    func start() {
        stop()
        do { try build(); running = true; failure = nil }
        catch { failure = "\(error)"; NSLog("Lumisong: audio failed: \(error)"); stop() }
    }

    func stop() {
        if aggID != kAudioObjectUnknown {
            if let p = procID { AudioDeviceStop(aggID, p); AudioDeviceDestroyIOProcID(aggID, p) }
            AudioHardwareDestroyAggregateDevice(aggID)
        }
        if tapID != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tapID) }
        tapID = AudioObjectID(kAudioObjectUnknown); aggID = AudioObjectID(kAudioObjectUnknown); procID = nil; running = false
    }

    struct Err: Error, CustomStringConvertible { let what: String; let code: OSStatus; var description: String { "\(what) (\(code))" } }
    private func check(_ s: OSStatus, _ what: String) throws { if s != noErr { throw Err(what: what, code: s) } }

    private func build() throws {
        // A tap on everything the Mac plays except Lumisong itself, left unmuted so you still hear it.
        let desc = CATapDescription(stereoGlobalTapButExcludeProcesses: [])
        desc.uuid = UUID(); desc.isPrivate = true; desc.muteBehavior = .unmuted; desc.name = "Lumisong"
        try check(AudioHardwareCreateProcessTap(desc, &tapID), "create tap")

        let outUID = try defaultOutputUID()
        let agg: [String: Any] = [
            kAudioAggregateDeviceNameKey: "Lumisong listener",
            kAudioAggregateDeviceUIDKey: UUID().uuidString,
            kAudioAggregateDeviceMainSubDeviceKey: outUID,
            kAudioAggregateDeviceIsPrivateKey: true,
            kAudioAggregateDeviceIsStackedKey: false,
            kAudioAggregateDeviceTapAutoStartKey: true,
            kAudioAggregateDeviceSubDeviceListKey: [[kAudioSubDeviceUIDKey: outUID]],
            kAudioAggregateDeviceTapListKey: [[kAudioSubTapDriftCompensationKey: true, kAudioSubTapUIDKey: desc.uuid.uuidString]],
        ]
        try check(AudioHardwareCreateAggregateDevice(agg as CFDictionary, &aggID), "create listener device")

        let ring = self.ring, size = ringSize
        try check(AudioDeviceCreateIOProcIDWithBlock(&procID, aggID, nil) { [weak self] _, inData, _, _, _ in
            guard let self else { return }
            let list = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: inData))
            guard let buf = list.first, let data = buf.mData else { return }
            let ch = max(1, Int(buf.mNumberChannels))
            let frames = Int(buf.mDataByteSize) / (MemoryLayout<Float>.size * ch)
            let p = data.assumingMemoryBound(to: Float.self)
            var w = self.writePos
            for f in 0..<frames {
                var v: Float = 0
                for c in 0..<ch { v += p[f * ch + c] }
                ring[w] = v / Float(ch); w = (w + 1) % size
            }
            self.writePos = w
        }, "listen")
        try check(AudioDeviceStart(aggID, procID), "start listening")
    }

    private func defaultOutputUID() throws -> String {
        var dev = AudioObjectID(kAudioObjectUnknown), size = UInt32(MemoryLayout<AudioObjectID>.size)
        var addr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDefaultSystemOutputDevice,
                                              mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
        try check(AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &dev), "find speakers")
        var uid: Unmanaged<CFString>?
        size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
        addr.mSelector = kAudioDevicePropertyDeviceUID
        try check(AudioObjectGetPropertyData(dev, &addr, 0, nil, &size, &uid), "name speakers")
        return uid!.takeRetainedValue() as String
    }

    /// The latest N samples as 8-bit (128 = silence), base64.
    func latest() -> String {
        var bytes = [UInt8](repeating: 128, count: N)
        let end = writePos
        for i in 0..<N {
            let v = ring[(end - N + i + ringSize) % ringSize]
            bytes[i] = UInt8(max(0, min(255, 128 + v * 127)))
        }
        return Data(bytes).base64EncodedString()
    }

    /// Rebuild when the speakers change (headphones in, AirPods connect), since the listener follows one device.
    func followOutputChanges() {
        var addr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDefaultSystemOutputDevice,
                                              mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
        AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &addr, .main) { [weak self] _, _ in self?.start() }
    }
}

// ---------- window ----------
final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, NSWindowDelegate {
    var window: NSWindow!
    var web: WKWebView!
    let audio = SystemAudio()
    var timer: Timer?
    var awake: NSObjectProtocol?

    func applicationDidFinishLaunching(_ n: Notification) {
        buildMenu()
        let cfg = WKWebViewConfiguration()
        cfg.preferences.isElementFullscreenEnabled = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
        cfg.userContentController.addUserScript(WKUserScript(
            source: "window.GlowMac = { wave: '', version: '\(version)' };", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self; web.uiDelegate = self
        web.setValue(false, forKey: "drawsBackground")

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1100, height: 700),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        window.title = "Lumisong"; window.titlebarAppearsTransparent = true; window.titleVisibility = .hidden
        window.backgroundColor = .black; window.appearance = NSAppearance(named: .darkAqua)
        window.collectionBehavior = [.fullScreenPrimary]
        window.contentView = web; window.delegate = self
        window.setFrameAutosaveName("Lumisong"); if !window.setFrameUsingName("Lumisong") { window.center() }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        web.load(URLRequest(url: PAGE))
        audio.start(); audio.followOutputChanges()
        // ~60 times a second, hand the page the latest sound.
        timer = Timer(timeInterval: 1.0 / 60, repeats: true) { [weak self] _ in
            guard let self, self.audio.running, self.window.isVisible else { return }
            self.web.evaluateJavaScript("window.GlowMac && (GlowMac.wave = '\(self.audio.latest())')", completionHandler: nil)
        }
        RunLoop.main.add(timer!, forMode: .common)
        // Keep the screen on while it's showing, like a video.
        awake = ProcessInfo.processInfo.beginActivity(options: [.idleDisplaySleepDisabled, .userInitiated], reason: "Showing the visualizer")
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ n: Notification) { audio.stop() }

    // Lumisong's own pages stay here; anything else opens in the browser.
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = a.request.url else { return decisionHandler(.cancel) }
        let ours = url.host == PAGE.host && url.path.hasPrefix("/lumisong")
        if ours || url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" { return decisionHandler(.allow) }
        NSWorkspace.shared.open(url); decisionHandler(.cancel)
    }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
        if let url = a.request.url { NSWorkspace.shared.open(url) }
        return nil
    }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { offline(e) }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { offline(e) }
    private func offline(_ e: Error) {
        let html = """
        <body style="background:#0b0814;color:#ddd;font:16px -apple-system;display:grid;place-items:center;height:100vh;margin:0">
        <div style="text-align:center"><h2>Lumisong needs the internet to start</h2><p>It loads the latest looks each time.</p>
        <button onclick="location.href='\(PAGE.absoluteString)'" style="font:inherit;padding:8px 18px;border-radius:10px">Try again</button></div></body>
        """
        web.loadHTMLString(html, baseURL: nil)
    }
    // The page's own alert/confirm (e.g. "Bring back hidden looks?").
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = m; a.runModal(); completionHandler()
    }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = m; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
        completionHandler(a.runModal() == .alertFirstButtonReturn)
    }
    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt p: String, defaultText d: String?, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = NSAlert(); a.messageText = p; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 24)); field.stringValue = d ?? ""; a.accessoryView = field
        completionHandler(a.runModal() == .alertFirstButtonReturn ? field.stringValue : nil)
    }

    private func buildMenu() {
        let main = NSMenu()
        let appItem = NSMenuItem(); main.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About Lumisong", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Hide Lumisong", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(withTitle: "Quit Lumisong", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu
        let editItem = NSMenuItem(); main.addItem(editItem)
        let edit = NSMenu(title: "Edit")
        edit.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        edit.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        edit.addItem(.separator())
        edit.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = edit
        let viewItem = NSMenuItem(); main.addItem(viewItem)
        let view = NSMenu(title: "View")
        let fs = view.addItem(withTitle: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fs.keyEquivalentModifierMask = [.command, .control]
        view.addItem(withTitle: "Reload", action: #selector(reload), keyEquivalent: "r")
        viewItem.submenu = view
        let winItem = NSMenuItem(); main.addItem(winItem)
        let win = NSMenu(title: "Window")
        win.addItem(withTitle: "Minimize", action: #selector(NSWindow.miniaturize(_:)), keyEquivalent: "m")
        win.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        winItem.submenu = win
        NSApp.mainMenu = main
    }
    @objc func reload() { web.load(URLRequest(url: PAGE)) }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
