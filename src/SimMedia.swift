import Cocoa
import WebKit
import AVFoundation
import AVKit
import ImageIO
import UniformTypeIdentifiers

// The assistant owns file selection. The embedded robot page has no file bridge.
final class ChatWebView: WKWebView {
    weak var app: App?
    private func accepts(_ drag: NSDraggingInfo) -> Bool {
        guard let app, app.simulation.active, app.simulation.ready, !app.simulation.running, app.simulation.view?.isHidden == false else { return false }
        let p = convert(drag.draggingLocation, from:nil)
        return p.x >= bounds.width - 394 && p.y > 68 &&
            drag.draggingPasteboard.availableType(from:[.fileURL,.png,.tiff]) != nil
    }
    private var highlighted = false
    private func highlight(_ on:Bool) {
        if highlighted != on {
            highlighted=on
            app?.emit(["event":"demoDrag","on":on])
        }
    }
    override func draggingEntered(_ sender:NSDraggingInfo)->NSDragOperation {
        guard accepts(sender) else {return super.draggingEntered(sender)}
        highlight(true)
        return .copy
    }
    override func draggingUpdated(_ sender:NSDraggingInfo)->NSDragOperation {
        let ok=accepts(sender)
        highlight(ok)
        return ok ? .copy : super.draggingUpdated(sender)
    }
    override func draggingExited(_ sender:NSDraggingInfo?) {
        highlight(false)
        super.draggingExited(sender)
    }
    override func prepareForDragOperation(_ sender:NSDraggingInfo)->Bool {
        accepts(sender) || super.prepareForDragOperation(sender)
    }
    override func performDragOperation(_ sender:NSDraggingInfo)->Bool {
        highlight(false)
        guard accepts(sender), let app else {return super.performDragOperation(sender)}
        let p=convert(sender.draggingLocation,from:nil)
        return app.media.paste(sender.draggingPasteboard, point:p)
    }
    override func performKeyEquivalent(with event:NSEvent)->Bool {
        if event.modifierFlags.intersection(.deviceIndependentFlagsMask) == .command,
           event.charactersIgnoringModifiers == "v", let app, app.simulation.active, !app.simulation.running,
           app.simulation.view?.isHidden == false, let responder=window?.firstResponder as? NSView,
           responder === self || (responder.isDescendant(of:self) && !responder.isDescendant(of:app.simulation.view)),
           app.media.paste(.general) {return true}
        return super.performKeyEquivalent(with:event)
    }
}

enum DemoReader {
    struct Problem: LocalizedError {
        let errorDescription:String?
        init(_ msg:String){errorDescription=msg}
    }
    static func jpeg(_ frame:CGImage,quality:Double=0.78) throws ->String {
        let data=NSMutableData()
        guard let dest=CGImageDestinationCreateWithData(data,UTType.jpeg.identifier as CFString,1,nil) else {throw Problem("图片无法编码")}
        CGImageDestinationAddImage(dest,frame,[kCGImageDestinationLossyCompressionQuality:quality] as CFDictionary)
        guard CGImageDestinationFinalize(dest) else {throw Problem("图片无法编码")}
        return data.base64EncodedString(options:[])
    }
    static func still(_ source:CGImageSource?) throws -> String {
        let options=[kCGImageSourceCreateThumbnailFromImageAlways:true,
                     kCGImageSourceCreateThumbnailWithTransform:true,
                     kCGImageSourceThumbnailMaxPixelSize:1024] as CFDictionary
        guard let source,let img=CGImageSourceCreateThumbnailAtIndex(source,0,options) else {
            throw Problem("图片无法读取，请换用 JPG 或 PNG")
        }
        return try jpeg(img)
    }
    static func clip(_ file:URL) async throws -> [String] {
        let asset=AVURLAsset(url:file)
        guard let track=try await asset.loadTracks(withMediaType:.video).first else {throw Problem("文件中没有视频轨道")}
        let range=try await track.load(.timeRange)
        let duration=range.duration.seconds
        let frameTime=try await track.load(.minFrameDuration).seconds
        let last=max(0,duration-(frameTime.isFinite && frameTime>0 ? frameTime : min(0.04,duration/6)))
        guard duration.isFinite, duration>0 else {throw Problem("视频时长无效")}
        let reader=AVAssetImageGenerator(asset:asset)
        reader.appliesPreferredTrackTransform=true
        reader.maximumSize=CGSize(width:512,height:512)
        let tolerance=CMTime(seconds:min(duration/15,0.15),preferredTimescale:60000)
        reader.requestedTimeToleranceAfter=tolerance
        reader.requestedTimeToleranceBefore=tolerance
        var frames=[String]()
        for i in 0..<6 {
            try Task.checkCancellation()
            // Duration itself is outside the video and can seek back to the first keyframe.
            let time=CMTime(seconds:range.start.seconds+last*Double(i)/5,preferredTimescale:60000)
            let frame=try await reader.image(at:time)
            frames.append(try jpeg(frame.image,quality:0.72))
        }
        return frames
    }
    static func read(_ file:URL) async throws -> Obj {
        let attr=try file.resourceValues(forKeys:[.isRegularFileKey,.fileSizeKey,.isSymbolicLinkKey])
        guard file.isFileURL,attr.isRegularFile==true,attr.isSymbolicLink != true else {throw Problem("请选择本地文件")}
        let name=file.lastPathComponent
        switch file.pathExtension.lowercased() {
        case "txt":
            guard (attr.fileSize ?? 0)<=64000, let text=String(data:try Data(contentsOf:file),encoding:.utf8)?.trimmingCharacters(in:.whitespacesAndNewlines),!text.isEmpty else {throw Problem("请使用非空 UTF-8 任务文字（不超过 64 KB）")}
            return ["kind":"text","text":text]
        case "mov","mp4","m4v":
            do {return ["kind":"video","frames":try await clip(file),"name":name]}
            catch {throw Problem("视频无法解码，请使用 H.264 或 HEVC 的 MP4、MOV")}
        case "jpg","jpeg","png","heic","heif","webp","tif","tiff","avif":
            return ["kind":"image","jpeg":try still(CGImageSourceCreateWithURL(file as CFURL,nil)),"name":name]
        default:throw Problem("请选择图片、MP4、MOV 或 TXT")
        }
    }
}

final class SimMedia:NSObject {
    unowned let host:App
    init(_ host:App){self.host=host}
    var job: Task<Void,Never>?
    var version=0
    var movie:URL?
    func reset() {
        version+=1
        job?.cancel()
        job=nil
        movie=nil
    }
    func choose(_ slot:String) {
        let panel=NSOpenPanel()
        panel.directoryURL=host.simulation.lessons
        panel.canChooseDirectories=slot=="all"
        panel.allowsMultipleSelection=slot=="all"
        panel.prompt="添加示教"
        panel.message=slot=="all" ? "选择一个任务文件夹，或一起选择初态、终态、视频和任务文字" : "选择"+(["start":"初态图片","end":"终态图片","video":"示教视频"][slot] ?? "文件")
        panel.allowedContentTypes=slot=="all" ? [.image,.movie,.plainText,.folder] : slot=="video" ? [.movie] : [.image]
        panel.beginSheetModal(for:host.window){ [weak self] result in
            if result == .OK { self?.load(panel.urls,slot:slot) }
        }
    }
    @objc func closePreview(_ sender:NSButton) {
        if let sheet=sender.window {host.window.endSheet(sheet)}
    }
    func play(){
        guard let movie else{return}
        let view=AVPlayerView(frame:NSRect(x:0,y:0,width:760,height:470))
        let panel=NSPanel(contentRect:NSRect(x:0,y:0,width:760,height:516),styleMask:[.titled,.closable,.resizable],backing:.buffered,defer:false)
        panel.title="示教视频 · 本机预览"
        let close=NSButton(title:"关闭预览",target:self,action:#selector(closePreview))
        close.frame=NSRect(x:640,y:477,width:105,height:32)
        close.keyEquivalent="\u{1b}"
        panel.contentView?.addSubview(view)
        panel.contentView?.addSubview(close)
        panel.isReleasedWhenClosed=false
        view.player=AVPlayer(url:movie)
        view.player?.isMuted=true
        host.window.beginSheet(panel){_ in view.player?.pause();view.player=nil}
        view.player?.play()
    }
    @discardableResult func paste(_ board:NSPasteboard,point:NSPoint?=nil)->Bool {
        // Finder drags may supply file-url strings per item without bridged NSURLs.
        var urls=board.readObjects(forClasses:[NSURL.self],options:[.urlReadingFileURLsOnly:true]) as? [URL] ?? []
        if urls.isEmpty {
            urls=(board.pasteboardItems ?? []).compactMap { item -> URL? in
                guard let value=item.string(forType:.fileURL),let url=URL(string:value),
                      url.isFileURL, (url.host ?? "").isEmpty || url.host=="localhost" else{return nil}
                return url
            }
        }
        let image=urls.isEmpty ? board.data(forType:.png) ?? board.data(forType:.tiff) : nil
        guard !urls.isEmpty || image != nil else{return false}
        let before=version
        let target=point.map{"document.elementFromPoint(\($0.x),\($0.y))"} ?? "document.activeElement"
        host.web.evaluateJavaScript("(\(target))?.closest('[data-demo]')?.dataset.demo"){ [weak self] value,_ in
            guard self?.version==before else{return}
            self?.load(urls,slot:value as? String ?? "all",image:image)
        }
        return true
    }
    func load(_ urls:[URL],slot:String,image:Data?=nil) {
        guard host.simulation.active, !host.simulation.running else{return}
        // Queue successive drops so a second photo cannot discard a decoding video.
        let ticket=version, previous=job
        host.emit(["event":"demoBegin"])
        job=Task { @MainActor [weak self] in
            await previous?.value
            guard let self,self.version==ticket else{return}
            var files=urls, errors=[String](), items=[Obj](), video:URL?
            if let image {
                do {
                    let jpeg=try DemoReader.still(CGImageSourceCreateWithData(image as CFData,nil))
                    items.append(["kind":"image","jpeg":jpeg,"name":"粘贴的图片"])
                } catch {errors.append(error.localizedDescription)}
            }
            var folderImport=false
            if files.count==1, let folder=files.first,
               (try? folder.resourceValues(forKeys:[.isDirectoryKey]).isDirectory)==true {
                folderImport=true
                // Only the four documented assets; never scan arbitrary files.
                files=["初态.jpg","终态.jpg","示教.mp4","任务.txt"].map{folder.appendingPathComponent($0)}.filter{FileManager.default.fileExists(atPath:$0.path)}
                if files.isEmpty {errors.append("此目录没有标准示教文件，请直接选择图片或视频")}
            }
            if files.count>4 {errors.append("请只选择一个任务，最多两张图、一个视频和一份 TXT");files=[]}
            for url in files {
                guard self.version==ticket else{return}
                do {
                    let item=try await DemoReader.read(url)
                    if item["kind"] as? String=="video" {
                        if video != nil {errors.append("一次只添加一个视频");continue}
                        video=url
                    }
                    items.append(item)
                } catch {errors.append(url.lastPathComponent+" · "+error.localizedDescription)}
            }
            guard self.version==ticket else{return}
            let replace=folderImport || files.count==4
            if replace && !items.isEmpty {self.movie=nil}
            if let video { self.movie=video }
            self.host.emit(["event":"demoLoaded","slot":slot,"items":items,"replace":replace,"errors":errors])
        }
    }
}
