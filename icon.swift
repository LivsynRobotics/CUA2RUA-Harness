import AppKit
let logo = NSImage(contentsOfFile:"livsyn-logo.pdf")!
func bitmap(_ w:Int,_ h:Int) -> NSBitmapImageRep {
    let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:w,pixelsHigh:h,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
    NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:rep)
    return rep
}
func save(_ rep:NSBitmapImageRep,_ path:String) {
    try! rep.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:path))
}
let full=bitmap(1200,140)
logo.draw(in:NSRect(x:0,y:0,width:1200,height:140))
save(full,CommandLine.arguments[2])
for size in [16,32,128,256,512] {
    for scale in [1,2] {
        let n=size*scale
        let rep=bitmap(n,n)
        let t=NSAffineTransform()
        t.scale(by:CGFloat(n)/1024)
        t.concat()
        let shape=NSBezierPath(roundedRect:NSRect(x:82,y:82,width:860,height:860),xRadius:200,yRadius:200)
        NSGradient(starting:.white,ending:NSColor(srgbRed:0.92,green:0.89,blue:1,alpha:1))!.draw(in:shape,angle:-70)
        let width=logo.size.width*0.255
        logo.draw(in:NSRect(x:144,y:340,width:736,height:344),from:NSRect(x:logo.size.width-width,y:0,width:width,height:logo.size.height),operation:.sourceOver,fraction:1)
        let path="icon_\(size)x\(size)"+(scale==1 ? "":"@2x")+".png"
        save(rep,CommandLine.arguments[1]+"/"+path)
    }
}
