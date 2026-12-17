import AppKit
import AVFoundation
import CoreGraphics

extension App {
    func reportPermissions() {
        emit(["event":"permissions",
              "mic":AVCaptureDevice.authorizationStatus(for:.audio) == .authorized,
              "screen":CGPreflightScreenCaptureAccess(),
              "control":trusted()])
    }

    // Only an explicit user action can initiate a system request.
    func requestPermission(_ key:String) {
        let defaults=UserDefaults.standard
        switch key {
        case "Microphone":
            if AVCaptureDevice.authorizationStatus(for:.audio) == .authorized {reportPermissions();return}
            if AVCaptureDevice.authorizationStatus(for:.audio) == .notDetermined {
                AVCaptureDevice.requestAccess(for:.audio) { [weak self] _ in
                    DispatchQueue.main.async {self?.reportPermissions()}
                }
                return
            }
        case "ScreenCapture":
            if CGPreflightScreenCaptureAccess() {reportPermissions();return}
            if !defaults.bool(forKey:"requestedScreen") {
                defaults.set(true,forKey:"requestedScreen")
                _=CGRequestScreenCaptureAccess()
                reportPermissions()
                return
            }
        case "Accessibility":
            if trusted() {reportPermissions();return}
            if !defaults.bool(forKey:"requestedAX") {
                defaults.set(true,forKey:"requestedAX")
                _=trusted(true)
                return
            }
        default:return
        }
        NSWorkspace.shared.open(URL(string:"x-apple.systempreferences:com.apple.preference.security?Privacy_"+key)!)
    }
}

extension App {
    // Check actual device I/O on demand, without invoking ASR, the network or any input event.
    @MainActor func testPermissions() async {
        guard !testing else {return}
        testing=true
        defer {testing=false}
        var micOK=false, screenOK=false, axOK=false
        if AVCaptureDevice.authorizationStatus(for:.audio) == .authorized {
            let probe=Mic()
            probe.start(false)
            for _ in 0..<30 {
                try? await Task.sleep(nanoseconds:80_000_000)
                if !probe.pcm.isEmpty {micOK=true;break}
            }
            probe.stop()
        }
        if CGPreflightScreenCaptureAccess() {
            let probe=display.active ? display : LiveDisplay()
            if probe !== display {await probe.start()}
            if probe.active {screenOK=await probe.latest() != nil}
            if probe !== display {probe.stop()}
        }
        if trusted(), CGPreflightPostEventAccess() {
            var role:CFTypeRef?
            if let pid=NSRunningApplication.runningApplications(withBundleIdentifier:"com.apple.finder").first?.processIdentifier {
                let finder=AXUIElementCreateApplication(pid)
                AXUIElementSetMessagingTimeout(finder,1)
                axOK=AXUIElementCopyAttributeValue(finder,kAXRoleAttribute as CFString,&role) == .success
            }
        }
        emit(["event":"tested","mic":micOK,"screen":screenOK,"control":axOK])
    }
}
