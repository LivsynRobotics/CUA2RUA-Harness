import Cocoa
import AVFoundation
import WebKit
import ScreenCaptureKit
import Carbon.HIToolbox

typealias Obj = [String:Any]
let resources = Bundle.main.resourceURL!
let support = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/LivsynMulti")
func json(_ value:Any) -> Data { try! JSONSerialization.data(withJSONObject:value) }

final class Worker {
    let writer=DispatchQueue(label:"org.livsyn.pipe")
    let process = Process(), input = Pipe(), output = Pipe()
    var handler: ((Obj)->Void)?
    func start(_ script:String, _ receive:@escaping (Obj)->Void) throws {
        let isVoice = script=="voice"
        process.executableURL = isVoice ? support.appendingPathComponent("voice/bin/python") : URL(fileURLWithPath:"/usr/bin/python3")
        process.arguments = ["-I","-B","-u",resources.appendingPathComponent(script+".py").path]
        process.environment = ["HOME":NSHomeDirectory(),"PATH":"/usr/bin:/bin:/usr/sbin:/sbin","LANG":"en_US.UTF-8","HF_HUB_OFFLINE":"1"]
        process.standardInput=input
        process.standardOutput=output
        handler=receive
        try process.run()
        DispatchQueue.global().async { [self] in
            var buf=Data()
            let f=output.fileHandleForReading
            while true {
                let part=f.availableData
                if part.isEmpty {break}
                buf.append(part)
                while let i=buf.firstIndex(of:10) {
                    if let evt=try? JSONSerialization.jsonObject(with:buf.prefix(upTo:i)) as? Obj {
                        DispatchQueue.main.async {self.handler?(evt)}
                    }
                    buf.removeSubrange(...i)
                }
            }
            DispatchQueue.main.async {self.handler?(["event":"exit"])}
        }
    }
    func send(_ obj:Obj) {
        let data=json(obj)+Data([10])
        writer.async { [self] in try? input.fileHandleForWriting.write(contentsOf:data) }
    }
    func stop() {
        handler=nil
        if process.isRunning {process.terminate()}
    }
}

final class Mic {
    var engine:AVAudioEngine?
    var generation=0
    var deviceChange:NSObjectProtocol?
    var pcm=[Float](), streamBuf=[Float](), speech=0.0, rate=48000.0
    var auto=false
    var event:((Obj)->Void)?
    var submit:((Obj)->Void)?
    func downsample16k(_ samples:[Float]) -> ([Float], Int) {
        let src=Int(rate.rounded())
        if src==16000 || samples.isEmpty {return (samples, 16000)}
        if src>16000 && src%16000==0 {
            let factor=src/16000
            let n=samples.count/factor
            var out=[Float](repeating:0,count:n)
            let inv=1.0/Float(factor)
            samples.withUnsafeBufferPointer { buf in
                for i in 0..<n {
                    var sum:Float=0
                    let base=i*factor
                    for j in 0..<factor {sum+=buf[base+j]}
                    out[i]=sum*inv
                }
            }
            return (out, 16000)
        }
        let ratio=Double(src)/16000.0
        let n=max(1,Int(Double(samples.count)/ratio))
        var out=[Float](repeating:0,count:n)
        let last=samples.count-1
        samples.withUnsafeBufferPointer { buf in
            for i in 0..<n {
                let pos=Double(i)*ratio
                let idx=min(last,Int(pos))
                let next=min(last,idx+1)
                let frac=Float(pos-Double(idx))
                out[i]=buf[idx]*(1-frac)+buf[next]*frac
            }
        }
        return (out, 16000)
    }
    func start(_ live:Bool) {
        stop()
        let ticket=generation
        auto=live
        if live {submit?(["op":"reset_vad","id":ticket])}
        AVCaptureDevice.requestAccess(for:.audio) { ok in
            DispatchQueue.main.async { [self] in
                guard ticket==generation else{return}
                guard ok else {event?(["event":"voiceError","text":"请在系统设置中允许灵生多模型使用麦克风","permission":"Microphone"]);return}
                let e=AVAudioEngine()
                let node=e.inputNode
                let fmt=node.outputFormat(forBus:0)
                guard fmt.sampleRate>0 && fmt.channelCount>0 else {event?(["event":"voiceError","text":"没有可用的麦克风"]);return}
                rate=fmt.sampleRate
                engine=e
                deviceChange=NotificationCenter.default.addObserver(forName:.AVAudioEngineConfigurationChange,object:e,queue:.main) { [weak self] _ in
                    guard let self,self.generation==ticket else{return}
                    self.stop();self.event?(["event":"voiceError","text":"输入设备已改变，请重新启动录音"])
                }
                node.installTap(onBus:0,bufferSize:1536,format:fmt) { buffer,_ in
                    guard let p=buffer.floatChannelData?[0] else{return}
                    let chunk=Array(UnsafeBufferPointer(start:p,count:Int(buffer.frameLength)))
                    DispatchQueue.main.async {
                        if self.generation==ticket {self.consume(chunk)}
                    }
                }
                do {try e.start();event?(["event":"listening"])}
                catch {stop();event?(["event":"voiceError","text":"麦克风启动失败，请检查输入设备"])}
            }
        }
    }
    func consume(_ chunk:[Float]) {
        guard !chunk.isEmpty else{return}
        let rms=sqrt(Double(chunk.reduce(Float(0)){$0+$1*$1})/Double(chunk.count))
        event?(["event":"level","value":min(1,rms*28)])
        if auto {
            let (s16,_)=downsample16k(chunk)
            streamBuf+=s16
            while streamBuf.count>=512 {
                let frame=Array(streamBuf.prefix(512))
                streamBuf.removeFirst(512)
                let bytes=frame.withUnsafeBytes {Data($0)}
                submit?(["op":"feed","audio":bytes.base64EncodedString(),"id":generation])
            }
        } else {
            pcm+=chunk
            speech+=Double(chunk.count)/rate
            if pcm.count>Int(rate*27) {finish()}
        }
    }
    func finish() {
        let valid=speech>=0.15 && Double(pcm.count)>rate*0.15
        let (samples,outRate)=downsample16k(pcm)
        let bytes=samples.withUnsafeBytes {Data($0)}
        stop()
        if !valid {event?(["event":"transcript","text":""]);return}
        event?(["event":"decoding"])
        submit?(["rate":outRate,"audio":bytes.base64EncodedString(),"id":generation])
    }
    func stop() {
        generation+=1
        if let deviceChange {NotificationCenter.default.removeObserver(deviceChange);self.deviceChange=nil}
        engine?.inputNode.removeTap(onBus:0)
        engine?.stop();engine=nil
        pcm=[];streamBuf=[];speech=0
    }
}

func trusted(_ prompt:Bool=false)->Bool {
    AXIsProcessTrustedWithOptions(["AXTrustedCheckOptionPrompt":prompt] as CFDictionary)
}
func performDesktop(_ a:Obj,_ id:CGDirectDisplayID)->Bool {
    guard let action=a["action"] as? String, trusted() else{return false}
    let src=CGEventSource(stateID:.hidSystemState)
    if action=="key" || action=="type" {
        guard let front=NSWorkspace.shared.frontmostApplication?.bundleIdentifier, !["com.apple.Terminal","com.googlecode.iterm2","com.mitchellh.ghostty"].contains(front) else {return false}
        guard let text=a["text"] as? String, !text.isEmpty else{return false}
        if action=="key" {
            guard let k=["return":36,"escape":53,"tab":48,"left":123,"right":124,"up":126,"down":125][text] else{return false}
            for down in [true,false] {CGEvent(keyboardEventSource:src,virtualKey:CGKeyCode(k),keyDown:down)?.post(tap:.cghidEventTap)}
        } else {
            guard text.count<=500, !text.unicodeScalars.contains(where:{CharacterSet.controlCharacters.contains($0)}) else{return false}
            for ch in text {
                let codes=Array(String(ch).utf16)
                for down in [true,false] {
                    let e=CGEvent(keyboardEventSource:src,virtualKey:0,keyDown:down)
                    e?.keyboardSetUnicodeString(stringLength:codes.count,unicodeString:codes)
                    e?.post(tap:.cghidEventTap)
                }
                usleep(800)
            }
        }
        return true
    }
    guard let x=a["x"] as? Int, let y=a["y"] as? Int, (0...1000).contains(x), (0...1000).contains(y) else{return false}
    let bounds=CGDisplayBounds(id)
    let pt=CGPoint(x:bounds.minX+(bounds.width-1)*Double(x)/1000,y:bounds.minY+(bounds.height-1)*Double(y)/1000)
    CGEvent(mouseEventSource:src,mouseType:.mouseMoved,mouseCursorPosition:pt,mouseButton:.left)?.post(tap:.cghidEventTap)
    if action=="scrollUp" || action=="scrollDown" {
        CGEvent(scrollWheelEvent2Source:src,units:.pixel,wheelCount:1,wheel1:action=="scrollUp" ? 460 : -460,wheel2:0,wheel3:0)?.post(tap:.cghidEventTap)
    } else if action=="click" || action=="doubleClick" {
        for i in 1...(action=="click" ? 1:2) {
            for t in [CGEventType.leftMouseDown,.leftMouseUp] {
                let e=CGEvent(mouseEventSource:src,mouseType:t,mouseCursorPosition:pt,mouseButton:.left)
                e?.setIntegerValueField(.mouseEventClickState,value:Int64(i))
                e?.post(tap:.cghidEventTap)
            }
        }
    } else {return false}
    return true
}

final class App:NSObject,NSApplicationDelegate,WKScriptMessageHandler,WKNavigationDelegate,AVAudioPlayerDelegate,NSWindowDelegate {
    var window:AssistantPanel!, web:WKWebView!
    let mic=Mic(), display=LiveDisplay()
    var player:AVAudioPlayer?, narrator:Worker?
    var audioID=0, pieces=[String](), ready=[Data]()
    var synthesizing=false, speechComplete=true
    var routeBusy=false, routeOp=""
    var testing=false
    var compact=false, changing=false, stayLarge=false
    var smallFrame=NSRect.zero,largeFrame=NSRect.zero
    var voice:Worker?, request:Worker?
    var pending:Obj?, lastApp:NSRunningApplication?
    var serial=0
    var shotTime=Date.distantPast
    var displayID:CGDirectDisplayID=0
    var monitor:NSObjectProtocol?
    var hotkey:EventHotKeyRef?
    var shotApp:NSRunningApplication?
    func bindShortcut() {
        var spec=EventTypeSpec(eventClass:OSType(kEventClassKeyboard),eventKind:UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(),{_,_,_ in
            guard let app=NSApp.delegate as? App else{return noErr}
            if app.window.isMiniaturized {app.window.deminiaturize(nil)}
            app.window.orderFrontRegardless()
            app.web.evaluateJavaScript("if(!document.querySelector('dialog').open)document.getElementById('mic').click()")
            return noErr
        },1,&spec,nil,nil)
        let identifier=EventHotKeyID(signature:0x4d554c54,id:1)
        RegisterEventHotKey(UInt32(kVK_Space),UInt32(controlKey|optionKey|shiftKey),identifier,GetApplicationEventTarget(),0,&hotkey)
    }
    func applicationDidFinishLaunching(_ note:Notification) {
        signal(SIGPIPE,SIG_IGN)
        bindShortcut()
        let menu=NSMenu()
        NSApp.mainMenu=menu
        let first=NSMenuItem()
        menu.addItem(first)
        let file=NSMenu()
        first.submenu=file
        file.addItem(withTitle:"退出灵生多模型",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let edit=NSMenuItem(title:"编辑",action:nil,keyEquivalent:"")
        menu.addItem(edit)
        let sub=NSMenu(title:"编辑")
        edit.submenu=sub
        for (name,fn,key) in [("撤销","undo:","z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            sub.addItem(withTitle:name,action:Selector(fn),keyEquivalent:key)
        }
        let config=WKWebViewConfiguration()
        config.userContentController.add(self,name:"bridge")
        web=WKWebView(frame:.zero,configuration:config)
        web.navigationDelegate=self
        window=AssistantPanel(contentRect:NSRect(x:0,y:0,width:850,height:740),styleMask:[.titled,.nonactivatingPanel,.closable,.miniaturizable,.resizable,.fullSizeContentView],backing:.buffered,defer:false)
        window.title="灵生多模型"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent=true
        window.isMovable=true
        window.isMovableByWindowBackground=false
        window.delegate=self
        window.hidesOnDeactivate=false
        window.isFloatingPanel=true
        window.level = .floating
        window.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.stationary]
        window.isReleasedWhenClosed=false
        window.standardWindowButton(.zoomButton)?.isHidden=true
        window.minSize=NSSize(width:390,height:206)
        window.contentView=web
        window.center()
        largeFrame=window.frame
        if let saved=UserDefaults.standard.string(forKey:"compactPosition") {
            let r=NSRect(origin:NSPointFromString(saved),size:NSSize(width:394,height:211))
            if NSScreen.screens.contains(where:{$0.visibleFrame.contains(r)}) {smallFrame=r}
        }
        display.failed={ [weak self] in self?.emit(["event":"screenError","text":"看屏已停止，请检查屏幕录制权限后重新开启"]) }
        mic.event={ [weak self] in self?.emit($0) }
        mic.submit={ [weak self] in self?.transcribe($0) }
        lastApp=NSWorkspace.shared.frontmostApplication
        monitor=NSWorkspace.shared.notificationCenter.addObserver(forName:NSWorkspace.didActivateApplicationNotification,object:nil,queue:.main) { [weak self] note in
            if let app=note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,app.processIdentifier != getpid(),app.activationPolicy == .regular {self?.lastApp=app;self?.foldIfNeeded()}
        }
        web.loadFileURL(resources.appendingPathComponent("index.html"),allowingReadAccessTo:resources)
        resize(true)
        window.orderFrontRegardless()
        DispatchQueue.main.async {
            self.warmRoute(prewarm:true)
            self.warmVoice()
            self.warmNarrator()
        }
    }
    func foldIfNeeded() {
        if !compact && !changing && !stayLarge {resize(true)}
    }
    func windowDidMove(_ notification:Notification) {
        guard compact,!changing,window.isVisible else{return}
        smallFrame=window.frame
        UserDefaults.standard.set(NSStringFromPoint(smallFrame.origin),forKey:"compactPosition")
    }
    func windowDidResignKey(_ notification:Notification) {
        DispatchQueue.main.async {if !self.window.isKeyWindow {self.foldIfNeeded()}}
    }
    func resize(_ small:Bool) {
        guard small != compact else{return}
        changing=true
        let savedScreen=small ? NSScreen.screens.first(where:{$0.visibleFrame.contains(smallFrame)}) : nil
        let area=(savedScreen ?? window.screen ?? NSScreen.main)!.visibleFrame
        if small {
            largeFrame=window.frame
            if smallFrame.isEmpty || !smallFrame.intersects(area) {
                smallFrame=NSRect(x:area.maxX-414,y:area.maxY-468,width:394,height:211)
            }
        } else {smallFrame=window.frame}
        compact=small
        window.minSize=NSSize(width:390,height:206)
        window.maxSize=NSSize(width:10000,height:10000)
        var r=small ? smallFrame : largeFrame
        r.size.width=min(r.width,area.width);r.size.height=min(r.height,area.height)
        r.origin.x=max(area.minX,min(r.minX,area.maxX-r.width))
        r.origin.y=max(area.minY,min(r.minY,area.maxY-r.height))
        window.setFrame(r,display:true)
        if small {window.maxSize=r.size;window.minSize=r.size}
        else {window.minSize=NSSize(width:510,height:605)}
        changing=false
        if !small {window.makeKeyAndOrderFront(nil)}
    }
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool {
        if window.isMiniaturized {window.deminiaturize(nil)}
        window.makeKeyAndOrderFront(nil)
        return true
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
        decisionHandler(action.request.url?.isFileURL==true && action.request.url?.path==resources.appendingPathComponent("index.html").path ? .allow:.cancel)
    }
    // AppKit does not count a floating NSPanel as an ordinary document window.
    // Dismissing an input-method window must never quit the assistant.
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {false}
    func windowShouldClose(_ sender:NSWindow)->Bool {
        guard sender === window else {return true}
        NSApp.terminate(nil)
        return false
    }
    func applicationWillTerminate(_ notification:Notification) {request?.stop();voice?.stop();mic.stop();display.stop();narrator?.stop()}
    func emit(_ obj:Obj) {
        web.evaluateJavaScript("window.receive("+String(decoding:json(obj),as:UTF8.self)+")")
    }
    func warmVoice() {
        guard voice==nil else{return}
        let w=Worker()
        do {
            try w.start("voice") { [weak self] e in
                guard let self else{return}
                if (e["event"] as? String)=="exit" {
                    self.voice=nil;self.mic.stop()
                    self.emit(["event":"voiceError","text":"本地 SenseVoice 启动失败，请检查语音组件"])
                } else if (e["event"] as? String)=="transcript", e["auto"] as? Bool==true {
                    guard e["id"] as? Int == self.mic.generation else{return}
                    let text=(e["text"] as? String ?? "").trimmingCharacters(in:.whitespacesAndNewlines)
                    if !text.isEmpty {
                        self.mic.stop()
                        self.emit(["event":"transcript","text":text])
                    }
                } else if e["id"] as? Int == self.mic.generation || e["id"]==nil {self.emit(e)}
            }
            voice=w;w.send(["op":"warm"])
        } catch {mic.stop();emit(["event":"voiceError","text":"未找到语音组件，请运行安装脚本"])}
    }
    func transcribe(_ obj:Obj) {warmVoice();voice?.send(obj)}
    func warmRoute(prewarm:Bool=false) {
        guard request==nil else{return}
        let w=Worker()
        do {
            try w.start("route") { [weak self] event in
                guard let self,let kind=event["event"] as? String else{return}
                if kind=="exit" {
                    if self.routeBusy {self.emit(["event":"error","text":"本地转发进程意外退出"])}
                    self.request=nil;self.routeBusy=false
                    return
                }
                if kind=="route" && self.routeOp=="check" {self.routeBusy=false}
                if kind=="done" || kind=="error" {self.routeBusy=false;self.pending=event["action"] as? Obj}
                self.emit(event)
            }
            request=w
            if prewarm {w.send(["op":"warm"])}
        } catch {emit(["event":"error","text":"无法启动本机 Python"])}
    }
    func launch(_ obj:Obj) {
        if routeBusy {request?.stop();request=nil;routeBusy=false}
        warmRoute()
        guard let w=request else{return}
        routeBusy=true
        routeOp=obj["op"] as? String ?? ""
        w.send(obj)
    }
    func capture(_ data:Obj) {
        serial+=1
        let ticket=serial
        Task { @MainActor in
            let shot=await display.latest()
            guard ticket==serial else{return}
            guard let shot else {
                display.stop()
                emit(["event":"screenError","text":"未取得实时画面，请检查录屏权限"])
                return
            }
            displayID=display.displayID;shotTime=Date()
            let front=NSWorkspace.shared.frontmostApplication
            shotApp=front?.processIdentifier==getpid() ? lastApp:front
            if let shotApp {lastApp=shotApp}
            var obj=data
            let model=(obj["config"] as? Obj)?["model"] as? String ?? ""
            let textOnly=model.hasPrefix("deepseek-")
            let wantClick=(obj["control"] as? Bool==true) && (LocalAction.clickTarget(obj["text"] as? String ?? "") != nil)
            let anchors=(model.hasPrefix("claude-") || model.hasPrefix("Qwen")) && obj["control"] as? Bool==true
            if textOnly || anchors || wantClick {
                let items = await Task.detached { screenText(shot) }.value
                guard ticket==serial else{return}
                if wantClick, let spec=LocalAction.clickTarget(obj["text"] as? String ?? ""),
                   let (cx,cy)=LocalAction.matchOCR(spec.label, in:items) {
                    let action:Obj=["action":spec.action,"x":cx,"y":cy,"reason":"点击 "+spec.label]
                    let quiet=(obj["config"] as? Obj)?["quietActions"] as? Bool ?? true
                    runLocalDesktop(action, quiet:quiet, ticket:ticket, requireShotMatch:true)
                    return
                }
                if items.isEmpty && textOnly {
                    emit(["event":"error","local":true,"text":"未识别到屏幕文字。看图片请切换到视觉模型"])
                    return
                }
                if !items.isEmpty {obj["screenText"]=Array(items.prefix(60))}
            }
            if !textOnly {obj["shot"]=shot}
            launch(obj)
        }
    }
    func runLocalDesktop(_ a:Obj, quiet:Bool, ticket:Int, requireShotMatch:Bool) {
        let target:NSRunningApplication?
        if requireShotMatch {
            guard trusted(), let s=shotApp, s==lastApp, Date().timeIntervalSince(shotTime)<45,
                  display.active, displayID==display.displayID, CGDisplayIsActive(displayID) != 0 else {
                emit(["event":"error","local":true,"text":"窗口已切换、操作过期或缺少辅助功能权限，请重新发起"])
                return
            }
            target=s
        } else {
            let front=NSWorkspace.shared.frontmostApplication
            let candidate=(front?.processIdentifier==getpid() ? lastApp : front)
            guard trusted(), let c=candidate, c.processIdentifier != getpid(),
                  c==lastApp || front?.processIdentifier==c.processIdentifier,
                  display.active, CGDisplayIsActive(display.displayID) != 0 else {
                emit(["event":"error","local":true,"text":"窗口已切换、看屏未就绪或缺少辅助功能权限，请重新发起"])
                return
            }
            target=c
            displayID=display.displayID
        }
        guard let target, target.processIdentifier != getpid() else {
            emit(["event":"error","local":true,"text":"未检测到目标窗口或缺少辅助功能权限"])
            return
        }
        let id=displayID
        let isPointer=a["x"] != nil && a["y"] != nil
        var hide=false
        if isPointer, let x=a["x"] as? Int, let y=a["y"] as? Int {
            let b=CGDisplayBounds(id)
            let p=NSPoint(x:b.minX+b.width*CGFloat(x)/1000,y:CGDisplayBounds(CGMainDisplayID()).height-b.minY-b.height*CGFloat(y)/1000)
            hide=window.frame.insetBy(dx:-3,dy:-3).contains(p)
        }
        if hide {window.orderOut(nil)} else {window.resignKey()}
        let alreadyActive=target.isActive
        if !alreadyActive {target.activate(options:[])}
        let delay=alreadyActive ? 0.01 : 0.08
        DispatchQueue.main.asyncAfter(deadline:.now()+delay) {
            let front=NSWorkspace.shared.frontmostApplication
            let sameTarget = front?.processIdentifier != getpid()
                && front?.processIdentifier == target.processIdentifier
                && (!requireShotMatch || self.shotApp == self.lastApp)
            let ok = ticket==self.serial && sameTarget && performDesktop(a,id)
            DispatchQueue.main.asyncAfter(deadline:.now()+0.06) {
                self.window.orderFrontRegardless()
                guard ticket==self.serial else{return}
                if !ok || !quiet {self.emit(["event":"delta","text":ok ? "已完成" : "未能执行操作，请检查目标窗口"])}
                self.emit(["event":"done","local":true,"success":ok])
            }
        }
    }
    func respond(_ obj:Obj) {
        if routeBusy {request?.stop();request=nil;routeBusy=false}
        pending=nil
        if let text=obj["text"] as? String, let name=Launcher.target(text),let url=Launcher.resolve(name) {
            serial+=1
            let ticket=serial
            resize(true)
            Task { @MainActor in
                let result=await Launcher.open(url)
                guard self.serial==ticket else{return}
                let quiet=(obj["config"] as? Obj)?["quietActions"] as? Bool ?? true
                if !result.1 || !quiet {emit(["event":"delta","text":result.0])}
                emit(["event":"done","local":true,"success":result.1])
            }
        } else if obj["control"] as? Bool==true, obj["screen"] as? Bool==true, let text=obj["text"] as? String, let action=LocalAction.direct(text) {
            serial+=1
            let ticket=serial
            let quiet=(obj["config"] as? Obj)?["quietActions"] as? Bool ?? true
            runLocalDesktop(action, quiet:quiet, ticket:ticket, requireShotMatch:false)
        } else if obj["screen"] as? Bool==true {capture(obj)} else {launch(obj)}
    }
    func warmNarrator() {
        guard narrator==nil else{return}
        let w=Worker()
        do {
            try w.start("voice") { [weak self] e in
                guard let self else{return}
                guard (e["event"] as? String)=="wav",let raw=e["data"] as? String,let data=Data(base64Encoded:raw) else {
                    self.narrator?.stop();self.narrator=nil;self.stopAudio()
                    self.emit(["event":"voiceError","text":"MeloTTS 未能合成语音，可关闭朗读后继续"])
                    return
                }
                guard e["id"] as? Int==self.audioID else{return}
                self.synthesizing=false
                self.ready.append(data);self.advanceAudio()
            }
            narrator=w;w.send(["op":"warm_tts"])
        } catch {emit(["event":"voiceError","text":"无法启动 MeloTTS"])}
    }
    func stopAudio() {
        audioID+=1
        player?.stop();player=nil
        pieces=[];ready=[];synthesizing=false;speechComplete=true
    }
    func speech(_ text:String, append:Bool=false, end:Bool=true) {
        if !append {stopAudio()}
        speechComplete=end
        warmNarrator()
        guard narrator != nil else{return}
        var part=""
        for ch in text {
            part.append(ch)
            if part.count>=72 || ("。？！!?；\n".contains(ch) && part.count>=6) || (part.count>=20 && "，,".contains(ch)) {
                pieces.append(part);part=""
            }
        }
        if !part.isEmpty {pieces.append(part)}
        pieces=pieces.filter{$0.rangeOfCharacter(from:.alphanumerics) != nil}
        advanceAudio()
    }
    func advanceAudio() {
        if player==nil && !ready.isEmpty {
            player=try? AVAudioPlayer(data:ready.removeFirst())
            player?.delegate=self
            if player?.play() != true {stopAudio();emit(["event":"voiceError","text":"音频输出不可用"]);return}
        }
        if ready.isEmpty && !synthesizing && !pieces.isEmpty {
            synthesizing=true
            narrator?.send(["op":"speak","text":pieces.removeFirst(),"id":audioID])
        } else if player==nil && !synthesizing && pieces.isEmpty && speechComplete {emit(["event":"spoken"])}
    }
    func audioPlayerDidFinishPlaying(_ current:AVAudioPlayer,successfully flag:Bool) {
        if player===current {player=nil;advanceAudio()}
    }
    func userContentController(_ c:WKUserContentController,didReceive message:WKScriptMessage) {
        guard message.frameInfo.isMainFrame,let obj=message.body as? Obj,let op=obj["op"] as? String else{return}
        switch op {
        case "load":
            let prefs=UserDefaults.standard.dictionary(forKey:"config") ?? Obj()
            emit(["event":"config","config":prefs])
        case "save":UserDefaults.standard.set(obj["config"],forKey:"config")
        case "check":launch(obj)
        case "send":respond(obj)
        case "watch":
            if obj["on"] as? Bool==true {
                guard CGPreflightScreenCaptureAccess() else {
                    requestPermission("ScreenCapture")
                    emit(["event":"screenError","text":"请在系统设置允许录屏，按提示重开灵生多模型后再点看屏"])
                    return
                }
                Task { @MainActor in
                    await display.start()
                    if display.active {emit(["event":"watching"])}
                }
            } else {display.stop()}
        case "cancel":
            serial+=1;pending=nil;mic.stop();stopAudio()
            if routeBusy {request?.stop();request=nil;routeBusy=false;warmRoute(prewarm:true)}
        case "listen":mic.start(obj["live"] as? Bool==true);warmVoice()
        case "finish":mic.finish()
        case "speak":
            let text=obj["text"] as? String ?? ""
            let append=obj["append"] as? Bool ?? false
            let end=obj["end"] as? Bool ?? true
            speech(text,append:append,end:end)
        case "mute":stopAudio()
        case "dragRects":
            guard let rects=obj["rects"] as? [[Double]] else{return}
            window.dragRects=rects.compactMap { r in
                guard r.count==4,r[2]>0,r[3]>0 else{return nil}
                return NSRect(x:r[0],y:r[1],width:r[2],height:r[3])
            }
        case "size":resize(obj["small"] as? Bool==true)
        case "hold":stayLarge=obj["on"] as? Bool==true
        case "permissions":reportPermissions()
        case "testPermissions":Task { @MainActor in await testPermissions() }
        case "authorize":requestPermission(obj["key"] as? String ?? "")
        case "access":
            let ok=trusted()
            if !ok {requestPermission("Accessibility")}
            emit(["event":"access","ok":ok])
        case "perform":
            guard let a=pending,trusted(),shotApp != nil,shotApp==lastApp,Date().timeIntervalSince(shotTime)<45,display.active,displayID==display.displayID,CGDisplayIsActive(displayID) != 0 else {
                emit(["event":"error","text":"窗口已切换、操作过期或缺少辅助功能权限，请重新发起","local":true]);return
            }
            pending=nil
            let target=shotApp, ticket=serial
            // Keep the panel visible unless it would intercept the target.
            let isPointer = a["x"] != nil && a["y"] != nil
            var hide=false
            if isPointer,let x=a["x"] as? Int,let y=a["y"] as? Int {
                let b=CGDisplayBounds(displayID)
                let p=NSPoint(x:b.minX+b.width*CGFloat(x)/1000,y:CGDisplayBounds(CGMainDisplayID()).height-b.minY-b.height*CGFloat(y)/1000)
                hide=window.frame.insetBy(dx:-3,dy:-3).contains(p)
            }
            if hide {window.orderOut(nil)} else {window.resignKey()}
            if target?.isActive != true {target?.activate(options:[])}
            DispatchQueue.main.asyncAfter(deadline:.now()+0.10) {
                let front=NSWorkspace.shared.frontmostApplication
                let ok=ticket==self.serial && front?.processIdentifier != getpid() && front?.processIdentifier==target?.processIdentifier && performDesktop(a,self.displayID)
                DispatchQueue.main.asyncAfter(deadline:.now()+0.18) {
                    self.window.orderFrontRegardless()
                    if ticket==self.serial {self.emit(["event":"acted","ok":ok])}
                }
            }
        case "open":
            web.evaluateJavaScript("document.querySelector('dialog').close()")
            resize(true)
            let paths=["clash":"/Applications/Clash Verge.app","clash-neo":"/Applications/Clash-Neo.app","switch":"/Applications/CC Switch.app"]
            let key=obj["key"] as? String ?? ""
            if let path=paths[key] {NSWorkspace.shared.open(URL(fileURLWithPath:path))}
            if ["Microphone","ScreenCapture","Accessibility"].contains(key) {
                NSWorkspace.shared.open(URL(string:"x-apple.systempreferences:com.apple.preference.security?Privacy_"+key)!)
            }
        default:break
        }
    }
}
let app=NSApplication.shared
let delegate=App()
app.delegate=delegate
app.setActivationPolicy(.regular)
app.run()
