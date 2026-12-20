import Cocoa
import WebKit

/// The simulation gets its own isolated web view. Only the assistant view has a desktop bridge.
final class Simulation: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    unowned let host: App
    var view: WKWebView!
    var placement=[NSLayoutConstraint]()
    var service: Worker?
    var page: URL?
    var active=false, ready=false, running=false
    var previousFrame=NSRect.zero
    var wasCompact=false
    var lastSize=NSSize.zero
    let lessons=support.appendingPathComponent("示教素材")
    func prepareLessons() throws {
        let fm=FileManager.default
        let source=resources.appendingPathComponent("示教素材")
        try fm.createDirectory(at:lessons,withIntermediateDirectories:true)
        for item in try fm.contentsOfDirectory(at:source,includingPropertiesForKeys:nil) {
            let target=lessons.appendingPathComponent(item.lastPathComponent)
            if !fm.fileExists(atPath:target.path) {try fm.copyItem(at:item,to:target)}
        }
    }

    init(_ host:App) {self.host=host}
    func toggle(_ enabled:Bool) {
        guard enabled != active else{return}
        let window=host.window!
        host.serial += 1
        host.request?.stop();host.request=nil;host.pending=nil
        host.display.stop()
        active=enabled
        if enabled {
            try? prepareLessons()
            wasCompact=host.compact
            host.resize(false)
            previousFrame=window.frame
            let area=(window.screen ?? NSScreen.main)!.visibleFrame
            window.minSize=NSSize(width:min(1168,area.width),height:min(680,area.height))
            let w=min(1700,area.width-24), h=min(1050,area.height-24)
            window.setFrame(NSRect(x:area.midX-w/2,y:area.midY-h/2,width:w,height:h),display:true)
            if view==nil { start() }
            else {
                NSLayoutConstraint.activate(placement)
                view.isHidden=false
                if ready {host.emit(["event":"simReady"])}
                else if let page {view.load(URLRequest(url:page))}
            }
            window.makeKeyAndOrderFront(nil)
        } else {
            cancel()
            view?.isHidden=true
            NSLayoutConstraint.deactivate(placement)
            view?.evaluateJavaScript("document.querySelectorAll('video').forEach(v=>v.pause())")
            window.minSize=NSSize(width:510,height:605)
            window.setFrame(previousFrame,display:true)
            if wasCompact {host.resize(true)}
        }
    }

    func start() {
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self,name:"workspace")
        config.mediaTypesRequiringUserActionForPlayback=[]
        let v=WKWebView(frame:.zero,configuration:config)
        view=v
        v.navigationDelegate=self
        v.translatesAutoresizingMaskIntoConstraints=false
        host.web.addSubview(v)
        placement=[
            v.leadingAnchor.constraint(equalTo:host.web.leadingAnchor,constant:12),
            v.topAnchor.constraint(equalTo:host.web.topAnchor,constant:74),
            v.trailingAnchor.constraint(equalTo:host.web.trailingAnchor,constant:-394),
            v.bottomAnchor.constraint(equalTo:host.web.bottomAnchor,constant:-14)
        ]
        NSLayoutConstraint.activate(placement)
        v.wantsLayer=true
        v.layer?.cornerRadius=14
        v.layer?.masksToBounds=true
        let worker=Worker()
        service=worker
        do {
            try worker.start("workspace"){ [weak self] data in
                guard let self else{return}
                guard let s=data["url"] as? String,let url=URL(string:s),url.host=="127.0.0.1",url.scheme=="http" else{
                    self.failure();return
                }
                self.page=url
                self.view.load(URLRequest(url:url))
            }
        } catch { failure() }
    }
    func failure(){
        ready=false
        service?.stop();service=nil
        view?.removeFromSuperview();view=nil;page=nil
        if active {host.emit(["event":"simFailure"])}
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        if active,action.navigationType == .linkActivated,action.targetFrame==nil,let url=action.request.url,url.scheme=="https",url.host=="huggingface.co",url.path.hasPrefix("/datasets/") {NSWorkspace.shared.open(url)}
        decisionHandler(action.request.url==page && action.targetFrame?.isMainFrame==true ? .allow:.cancel)
    }
    func webView(_ webView:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error){if webView===view {failure()}}
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView){if webView===view {failure()}}
    func userContentController(_ c:WKUserContentController,didReceive m:WKScriptMessage){
        guard m.webView===view,m.frameInfo.isMainFrame,m.frameInfo.request.url==page,let event=m.body as? String else{return}
        if event=="error" {failure();return}
        if event=="ready" {ready=true}
        guard active else{return}
        switch event {
        case "ready":host.emit(["event":"simReady"])
        case "clear":host.emit(["event":"simClear"])
        case "takeover":takeover()
        default:break
        }
    }
    func folder(){
        try? prepareLessons()
        if !NSWorkspace.shared.open(lessons) {
            host.emit(["event":"error","local":true,"text":"未找到示教素材目录，请重新安装仿真资源。"])
        }
    }
    func takeover(){
        if running {
            host.serial+=1;host.request?.stop();host.request=nil;host.pending=nil
            cancel()
            host.emit(["event":"simTakeover"])
        }
    }
    func cancel(){
        running=false
        view?.evaluateJavaScript("window.simCancel?.()")
    }
    func finish(){
        running=false
        view?.evaluateJavaScript("window.simFinish?.()")
    }
    func failTurn(_ message:String){
        cancel()
        host.emit(["event":"error","local":true,"text":message])
    }
    func observe(_ obj:Obj) {
        guard active,ready,let view,!view.isHidden,!host.window.isMiniaturized else {failTurn("请先打开仿真并等待画面就绪");return}
        host.serial+=1
        let ticket=host.serial
        host.pending=nil
        if !running {view.evaluateJavaScript("window.simBegin()")}
        running=true
        lastSize=view.bounds.size
        DispatchQueue.main.asyncAfter(deadline:.now()+0.26){[self] in
            guard running,ticket==host.serial else{return}
            let options=WKSnapshotConfiguration()
            options.snapshotWidth=NSNumber(value:Double(min(1600,view.bounds.width))/max(1,host.window.backingScaleFactor))
            view.takeSnapshot(with:options){[self] image,error in
                guard running,ticket==host.serial else{return}
                guard view.bounds.size==lastSize,!view.isHidden,let image,
                      let tiff=image.tiffRepresentation,let rep=NSBitmapImageRep(data:tiff),
                      let jpeg=rep.representation(using:.jpeg,properties:[.compressionFactor:0.75]) else{
                    failTurn("仿真画面未就绪，请重试");return
                }
                var payload:Obj=["op":"simSend","config":obj["config"] ?? Obj(),
                                 "text":obj["text"] ?? "","control":obj["control"] as? Bool == true,
                                 "shot":jpeg.base64EncodedString()]
                if let demo=obj["demo"] as? Obj {payload["demo"]=demo}
                payload["guide"]=try? String(contentsOf:resources.appendingPathComponent("controls.txt"),encoding:.utf8)
                host.emit(["event":"simFrame","shot":payload["shot"]!,"guide":payload["guide"] ?? ""])
                host.launch(payload)
                // A stalled event stream can send keepalives without producing a step.
                DispatchQueue.main.asyncAfter(deadline:.now()+155){[weak self] in
                    guard let self,self.running,self.host.serial==ticket,self.host.request != nil,self.host.pending==nil else{return}
                    self.host.request?.stop()
                    self.host.request=nil
                    self.cancel()
                    self.host.emit(["event":"error","text":"模型等待超过 155 秒，本轮已结束。","upstream":true])
                }
            }
        }
    }
    func perform() {
        guard active,running,ready,let view,!view.isHidden,view.bounds.size==lastSize,
              let action=host.pending else{failTurn("工作区已改变，操作已停止");return}
        host.pending=nil
        let ticket=host.serial
        view.callAsyncJavaScript("return await window.simAct(action)",arguments:["action":action],in:nil,in:.page){ [self] result in
            guard running,ticket==host.serial else{return}
            switch result{
            case .success(let value):
                host.emit(["event":"acted","ok":true,"outcome":value as? String ?? ""])
            case .failure:failTurn("未能执行本步操作，请检查终端焦点和指令。")
            }
        }
    }
}
