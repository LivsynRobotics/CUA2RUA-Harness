import Cocoa

enum Teaching {
    static let file=support.appendingPathComponent("teaching.json")

    static func load() throws -> Obj? {
        guard FileManager.default.fileExists(atPath:file.path) else {return nil}
        guard let value=try JSONSerialization.jsonObject(with:Data(contentsOf:file)) as? Obj else {
            throw CocoaError(.fileReadCorruptFile)
        }
        return value
    }

    static func save(_ value:Any?) throws {
        guard let value=value as? Obj else { throw CocoaError(.fileWriteUnknown) }
        let data=try JSONSerialization.data(withJSONObject:value)
        let fm=FileManager.default
        try fm.createDirectory(at:support,withIntermediateDirectories:true)
        let tmp=support.appendingPathComponent(UUID().uuidString)
        defer {try? fm.removeItem(at:tmp)}
        guard fm.createFile(atPath:tmp.path,contents:data,attributes:[.posixPermissions:0o600]),
              rename(tmp.path,file.path)==0 else { throw CocoaError(.fileWriteUnknown) }
    }

    // Only read the clipboard after an explicit press. Strip metadata and limit image cost.
    static func pasteJPEG() -> String? {
        guard let image=NSImage(pasteboard:.general),
              let cg=image.cgImage(forProposedRect:nil,context:nil,hints:nil) else {return nil}
        let scale=min(1,1280.0/Double(max(cg.width,cg.height)))
        let w=max(1,Int(Double(cg.width)*scale)),h=max(1,Int(Double(cg.height)*scale))
        guard let ctx=CGContext(data:nil,width:w,height:h,bitsPerComponent:8,bytesPerRow:0,
                                space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue)
        else {return nil}
        ctx.interpolationQuality = .high
        ctx.draw(cg,in:CGRect(x:0,y:0,width:w,height:h))
        guard let frame=ctx.makeImage() else {return nil}
        return NSBitmapImageRep(cgImage:frame).representation(using:.jpeg,properties:[.compressionFactor:0.8])?.base64EncodedString()
    }
}
