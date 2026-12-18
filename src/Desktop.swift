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
            cfg.minimumFrameInterval=CMTime(value:1,timescale:15)
            cfg.width=min(d.width,960)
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
        for _ in 0..<150 {
            guard current==sequence else{return nil}
            if queue.sync(execute:{frame != nil}) {
                return await withCheckedContinuation { continuation in
                    queue.async {
                        guard let pixel=self.frame else {continuation.resume(returning:nil);return}
                        let data=self.context.jpegRepresentation(of:CIImage(cvPixelBuffer:pixel),colorSpace:CGColorSpaceCreateDeviceRGB(),options:[.init(rawValue:kCGImageDestinationLossyCompressionQuality as String):0.55])
                        continuation.resume(returning:data?.base64EncodedString())
                    }
                }
            }
            try? await Task.sleep(nanoseconds:20_000_000)
        }
        return nil
    }
}

enum Launcher {
    static let names=[
        "微信":"com.tencent.xinWeChat","wechat":"com.tencent.xinWeChat","weixin":"com.tencent.xinWeChat",
        "飞书":"com.electron.lark","feishu":"com.electron.lark","lark":"com.electron.lark",
        "qq":"com.tencent.qq","qqq":"com.tencent.qq","贴q":"com.tencent.qq","扣扣":"com.tencent.qq","q q":"com.tencent.qq","腾讯qq":"com.tencent.qq",
        "钉钉":"com.alibaba.DingTalkMac","企业微信":"com.tencent.WeWorkMac",
        "访达":"com.apple.finder","finder":"com.apple.finder","备忘录":"com.apple.Notes",
        "音乐":"com.apple.Music","日历":"com.apple.iCal","设置":"com.apple.systempreferences",
        "系统设置":"com.apple.systempreferences","浏览器":"com.apple.Safari","谷歌浏览器":"com.google.Chrome","chrome":"com.google.Chrome",
        "终端":"com.apple.Terminal","terminal":"com.apple.Terminal","vscode":"com.microsoft.VSCode",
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
                let url=URL(fileURLWithPath:path).appendingPathComponent(file)
                let base=file.dropLast(4).lowercased().replacingOccurrences(of:" ",with:"")
                if base==key {return url}
                let localized=FileManager.default.displayName(atPath:url.path).replacingOccurrences(of:".app",with:"").lowercased().replacingOccurrences(of:" ",with:"")
                if localized==key {return url}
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
            for _ in 0..<120 {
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
                try? await Task.sleep(nanoseconds:30_000_000)
            }
            if focused {return (title+" 已启动，但未确认主窗口可见。",false)}
            return (title+" 未切换到前台，请检查启动状态。",false)
        } catch {return ("无法启动"+title+"。",false)}
    }
}

enum LocalAction {
    static func direct(_ text:String) -> Obj? {
        let s=text.precomposedStringWithCompatibilityMapping
            .trimmingCharacters(in:.whitespacesAndNewlines.union(CharacterSet(charactersIn:"。！？!?.，,")))
        let lower=s.lowercased()
        if lower.range(of:"^(?:灵生[，, ]*)?(?:麻烦你?|请你?|帮我|给我)?(?:向下|往下)(?:滚动|滚|滑|滑动|翻页|翻)(?:一下|一页|一点)?$",options:.regularExpression) != nil {
            return ["action":"scrollDown","x":500,"y":500,"reason":"向下滚动"]
        }
        if lower.range(of:"^(?:灵生[，, ]*)?(?:麻烦你?|请你?|帮我|给我)?(?:向上|往上)(?:滚动|滚|滑|滑动|翻页|翻)(?:一下|一页|一点)?$",options:.regularExpression) != nil {
            return ["action":"scrollUp","x":500,"y":500,"reason":"向上滚动"]
        }
        let keyMap:[String:String]=[
            "回车":"return","按回车":"return","换行":"return","enter":"return","return":"return",
            "esc":"escape","按esc":"escape","escape":"escape",
            "tab":"tab","按tab":"tab",
            "向左":"left","左方向键":"left","向右":"right","右方向键":"right",
            "向上":"up","上方向键":"up","向下":"down","下方向键":"down"
        ]
        let stripped=lower.replacingOccurrences(of:" ",with:"")
        if let k=keyMap[stripped] {return ["action":"key","text":k,"reason":"按键 "+k]}
        if let re=try? NSRegularExpression(pattern:"^(?:灵生[，, ]*)?(?:麻烦你?|请你?|帮我|给我)?(?:输入|打字|填入|写上)[：: ]+(.+)$"),
           let m=re.firstMatch(in:s,range:NSRange(s.startIndex...,in:s)),
           let r=Range(m.range(at:1),in:s) {
            let val=String(s[r]).trimmingCharacters(in:.whitespaces)
            if !val.isEmpty && val.count<=200 {return ["action":"type","text":val,"reason":"输入文字"]}
        }
        return nil
    }
    static func clickTarget(_ text:String) -> (action:String, label:String)? {
        let s=text.precomposedStringWithCompatibilityMapping
            .trimmingCharacters(in:.whitespacesAndNewlines.union(CharacterSet(charactersIn:"。！？!?.，,")))
        guard let re=try? NSRegularExpression(pattern:"^(?:灵生[，, ]*)?(?:麻烦你?|请你?|帮我|给我)?(双击|点击|点一下|点开|点)[：: ]*(?:一下)?[「\"']?([^「」\"'，。！？\\n]{1,24}?)[」\"']?(?:按钮|图标|链接|标签|选项|一下|吧)?$"),
              let m=re.firstMatch(in:s,range:NSRange(s.startIndex...,in:s)),
              let rVerb=Range(m.range(at:1),in:s), let rLabel=Range(m.range(at:2),in:s) else{return nil}
        let label=String(s[rLabel]).trimmingCharacters(in:.whitespaces)
        guard !label.isEmpty else{return nil}
        return (s[rVerb]=="双击" ? "doubleClick" : "click", label)
    }
    static func matchOCR(_ label:String, in items:[[String:Any]]) -> (Int,Int)? {
        let key=label.lowercased().replacingOccurrences(of:" ",with:"")
        let exact=items.filter { ($0["text"] as? String ?? "").lowercased().replacingOccurrences(of:" ",with:"")==key }
        let hits:[[String:Any]]
        if exact.count==1 {hits=exact}
        else if exact.isEmpty && key.count>=2 {
            hits=items.filter { ($0["text"] as? String ?? "").lowercased().replacingOccurrences(of:" ",with:"").contains(key) }
        } else {return nil}
        guard hits.count==1, let x=hits[0]["x"] as? Int, let y=hits[0]["y"] as? Int else{return nil}
        return (x,y)
    }
}
