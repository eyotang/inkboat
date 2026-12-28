// Local helper compiled into a private directory by offline-review.mjs.
// Only the staged, fixed names below may be opened.
import Foundation
import PDFKit
import Vision
import AppKit

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data(message.utf8))
    exit(1)
}
func recognize(_ image: CGImage) throws -> String {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["zh-Hans", "en-US"]
    if #available(macOS 13, *) { request.automaticallyDetectsLanguage = true }
    request.usesLanguageCorrection = true
    try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
    return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
}
let args = CommandLine.arguments
guard args.count == 3, ["input.pdf", "input.png", "input.jpg", "input.jpeg", "input.webp"].contains(args[1]) else {
    fail("invalid input")
}
let source = URL(fileURLWithPath: args[1])
var pages = [String]()
var scanned = [Int]()
do {
    if args[1] == "input.pdf" {
        guard let document = PDFDocument(url: source) else { fail("invalid pdf") }
        guard !document.isLocked else { fail("locked") }
        guard (1...2000).contains(document.pageCount), document.allowsCopying else { fail("locked or too long") }
        var used = 0
        for n in 0..<document.pageCount {
            try autoreleasepool {
                guard let page = document.page(at: n) else { fail("invalid page") }
                let body = page.string ?? ""
                if args[2] == "auto" && !body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !body.contains("�") {
                    pages.append(body)
                } else {
                    let size = page.bounds(for: .mediaBox).size
                    guard size.width > 0 && size.height > 0 else { fail("empty page") }
                    let ratio = 2200 / max(size.width, size.height)
                    let thumb = page.thumbnail(of: CGSize(width: size.width * ratio, height: size.height * ratio), for: .mediaBox)
                    guard let image = thumb.cgImage(forProposedRect: nil, context: nil, hints: nil) else { fail("render") }
                    pages.append(try recognize(image))
                    scanned.append(n)
                }
                used += pages[n].utf8.count
                guard used <= 16 * 1024 * 1024 else { fail("review limit") }
            }
        }
    } else {
        guard let image = NSImage(contentsOf: source)?.cgImage(forProposedRect: nil, context: nil, hints: nil) else { fail("invalid image") }
        pages = [try recognize(image)]
        scanned = [0]
    }
    let out = try JSONSerialization.data(withJSONObject: ["pages": pages, "ocr": scanned.count, "scanned": scanned])
    guard out.count <= (args[1] == "input.pdf" ? 32 : 8) * 1024 * 1024 else { fail("too long") }
    FileHandle.standardOutput.write(out)
} catch {
    fail("recognition failed")
}
