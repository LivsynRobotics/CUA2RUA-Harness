import Cocoa
import AVFoundation
import ScreenCaptureKit
import CoreImage

final class AssistantPanel:NSPanel {
    override var canBecomeKey:Bool {true}
    override var canBecomeMain:Bool {true}

    // CSS pixels and AppKit points coincide at the web view's default zoom.
    // Intercept the original click before WebKit can begin a link/image drag.
    var dragRects=[NSRect]()
    private var anchor:NSPoint?
    override func sendEvent(_ event:NSEvent) {
        let local=event.locationInWindow
        switch event.type {
        case .leftMouseDown:
            anchor=nil
            let point=NSPoint(x:local.x,y:frame.height-local.y)
            let titleStrip=point.y>=0 && point.y<25 && point.x>=78 && point.x<frame.width-6
            if titleStrip || dragRects.contains(where:{$0.contains(point)}) {
                anchor=local
                return
            }
        case .leftMouseDragged:
            if let anchor {
                let cursor=convertPoint(toScreen:local)
                var destination=frame
                destination.origin=NSPoint(x:cursor.x-anchor.x,y:cursor.y-anchor.y)
                let screen=NSScreen.screens.first(where:{$0.frame.contains(cursor)}) ?? self.screen
                setFrameOrigin(constrainFrameRect(destination,to:screen).origin)
                return
            }
        case .leftMouseUp:
            if anchor != nil {anchor=nil;return}
        default:break
        }
        super.sendEvent(event)
    }
}

// Keep a single downsampled frame in memory. Idle screens need no new frame.
final class LiveDisplay:NSObject,SCStreamDelegate,SCStreamOutput, @unchecked Sendable {
    private var stream:SCStream?
    private let queue=DispatchQueue(label:"org.livsyn.frames",qos:.userInitiated)
    private let context=CIContext(options:[.cacheIntermediates:false])
    private var frame:CVPixelBuffer?
    private var sequence=0
    var displayID:CGDirectDisplayID=0
    var failed:(()->Void)?
    var active:Bool {stream != nil}

    func stop() {
        sequence+=1
        let old=stream
        queue.sync {stream=nil;frame=nil}
        if let old {old.stopCapture(completionHandler:nil)}
    }
    @MainActor func start() async {
        stop()
        let current=sequence
        do {
            let available=try await SCShareableContent.excludingDesktopWindows(false,onScreenWindowsOnly:true)
            guard current==sequence else{return}
            let screen=NSScreen.screens.first(where:{$0.frame.contains(NSEvent.mouseLocation)})
            displayID=(screen?.deviceDescription[.init("NSScreenNumber")] as? NSNumber)?.uint32Value ?? CGMainDisplayID()
            guard let d=available.displays.first(where:{$0.displayID==displayID}) else{throw NSError(domain:"display",code:1)}
            let omit=available.applications.filter{$0.processID==getpid()}
            guard !omit.isEmpty else{throw NSError(domain:"display",code:2)}
            let filter=SCContentFilter(display:d,excludingApplications:omit,exceptingWindows:[])
            let cfg=SCStreamConfiguration()
            cfg.minimumFrameInterval=CMTime(value:1,timescale:3)
            cfg.width=min(d.width,1536)
            cfg.height=cfg.width*d.height/d.width
            cfg.showsCursor=true
            cfg.pixelFormat=kCVPixelFormatType_32BGRA
            cfg.queueDepth=4
            cfg.capturesAudio=false
            let s=SCStream(filter:filter,configuration:cfg,delegate:self)
            try s.addStreamOutput(self,type:.screen,sampleHandlerQueue:queue)
            queue.sync {stream=s}
            try await s.startCapture()
            if current != sequence {try? await s.stopCapture()}
        } catch {
            if current==sequence {stop();failed?()}
        }
    }
    func stream(_ stream:SCStream,didStopWithError error:Error) {
        DispatchQueue.main.async {
            if stream===self.stream {self.stop();self.failed?()}
        }
    }
    func stream(_ stream:SCStream,didOutputSampleBuffer sampleBuffer:CMSampleBuffer,of type:SCStreamOutputType) {
        guard stream===self.stream,type == .screen,sampleBuffer.isValid,
              let items=CMSampleBufferGetSampleAttachmentsArray(sampleBuffer,createIfNecessary:false) as? [[SCStreamFrameInfo:Any]],
              let raw=items.first?[.status] as? Int,SCFrameStatus(rawValue:raw) == .complete,
              let pixel=sampleBuffer.imageBuffer else{return}
        frame=pixel
    }
    @MainActor func latest() async -> String? {
        let current=sequence
        for _ in 0..<65 {
            guard current==sequence else{return nil}
            if queue.sync(execute:{frame != nil}) {
                return await withCheckedContinuation { continuation in
                    queue.async {
                        guard let pixel=self.frame else {continuation.resume(returning:nil);return}
                        let data=self.context.jpegRepresentation(of:CIImage(cvPixelBuffer:pixel),colorSpace:CGColorSpaceCreateDeviceRGB(),options:[.init(rawValue:kCGImageDestinationLossyCompressionQuality as String):0.78])
                        continuation.resume(returning:data?.base64EncodedString())
                    }
                }
            }
            try? await Task.sleep(nanoseconds:80_000_000)
        }
        return nil
    }
}

enum Launcher {
    static let names=[
        "微信":"com.tencent.xinWeChat","wechat":"com.tencent.xinWeChat","weixin":"com.tencent.xinWeChat",
        "qq":"com.tencent.qq","qqq":"com.tencent.qq","贴q":"com.tencent.qq","扣扣":"com.tencent.qq","q q":"com.tencent.qq","腾讯qq":"com.tencent.qq",
        "访达":"com.apple.finder","finder":"com.apple.finder","备忘录":"com.apple.Notes",
        "音乐":"com.apple.Music","日历":"com.apple.iCal","设置":"com.apple.systempreferences",
        "系统设置":"com.apple.systempreferences","浏览器":"com.apple.Safari","谷歌浏览器":"com.google.Chrome",
        "计算器":"com.apple.calculator","文本编辑":"com.apple.TextEdit","预览":"com.apple.Preview"
    ]
    static func target(_ text:String) -> String? {
        let clean=text.precomposedStringWithCompatibilityMapping.lowercased()
            .trimmingCharacters(in:.whitespacesAndNewlines.union(.punctuationCharacters))
        let regex=try! NSRegularExpression(pattern:"^(?:灵生[，, ]*)?(?:麻烦你|麻烦|请你|请)?(?:帮我|给我|为我|帮忙)?(?:打开|启动|唤起|切到|切换到|调出|运行|open +|launch +) *(?:一下)? *([a-z0-9一-龥][a-z0-9一-龥 .+_-]{0,42}?)(?:应用程序|应用|软件|客户端|一下|吧|好吗)?$")
        guard let match=regex.firstMatch(in:clean,range:NSRange(clean.startIndex...,in:clean)),
              let r=Range(match.range(at:1),in:clean) else{return nil}
        return String(clean[r]).trimmingCharacters(in:.whitespaces)
    }
    static func resolve(_ name:String)->URL? {
        let key=name.replacingOccurrences(of:" ",with:"")
        if let id=names[key],let url=NSWorkspace.shared.urlForApplication(withBundleIdentifier:id) {return url}
        for path in ["/Applications","/System/Applications","/System/Applications/Utilities",NSHomeDirectory()+"/Applications"] {
            for file in (try? FileManager.default.contentsOfDirectory(atPath:path)) ?? [] where file.hasSuffix(".app") {
                if file.dropLast(4).lowercased().replacingOccurrences(of:" ",with:"")==key {
                    return URL(fileURLWithPath:path).appendingPathComponent(file)
                }
            }
        }
        return nil
    }
    @MainActor static func open(_ url:URL) async -> (String,Bool) {
        let title=url.deletingPathExtension().lastPathComponent
        let options=NSWorkspace.OpenConfiguration()
        options.activates=true
        options.createsNewApplicationInstance=false
        do {
            let app=try await NSWorkspace.shared.openApplication(at:url,configuration:options)
            app.unhide()
            app.activate(options:[])
            var focused=false
            for _ in 0..<45 {
                try? await Task.sleep(nanoseconds:100_000_000)
                if !app.isTerminated && NSWorkspace.shared.frontmostApplication?.processIdentifier==app.processIdentifier {
                    focused=true
                    let windows=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID) as? [Obj] ?? []
                    let visible=windows.contains { w in
                        guard w[kCGWindowOwnerPID as String] as? Int32==app.processIdentifier,
                              w[kCGWindowLayer as String] as? Int==0,
                              let bounds=w[kCGWindowBounds as String] as? Obj else{return false}
                        return (bounds["Width"] as? Double ?? 0)>90 && (bounds["Height"] as? Double ?? 0)>70
                    }
                    if visible {return ("已打开"+title+"。",true)}
                }
            }
            if focused {return (title+" 已启动，但未确认主窗口可见。",false)}
            return (title+" 未切换到前台，请检查启动状态。",false)
        } catch {return ("无法启动"+title+"。",false)}
    }
}
