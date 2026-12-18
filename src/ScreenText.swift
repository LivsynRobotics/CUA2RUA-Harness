import Foundation
import Vision

// Convert Vision's bottom-left coordinates to the same 0–1000 space as desktop actions.
func screenText(_ jpeg:String) -> [[String:Any]] {
    guard let data=Data(base64Encoded:jpeg) else{return []}
    let request=VNRecognizeTextRequest()
    request.recognitionLanguages=["zh-Hans","zh-Hant","en-US"]
    request.recognitionLevel = .fast
    request.minimumTextHeight=0.012
    request.usesLanguageCorrection=false
    do {try VNImageRequestHandler(data:data,options:[:]).perform([request])}
    catch {return []}
    return (request.results ?? []).compactMap { observation in
        guard let label=observation.topCandidates(1).first?.string, !label.isEmpty else{return nil}
        let box=observation.boundingBox
        return ["text":label,"x":Int((box.midX*1000).rounded()),"y":Int(((1-box.midY)*1000).rounded())]
    }
}
