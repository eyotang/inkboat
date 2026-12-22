// Compare the content viewport of the Vue build with the native NSH window.
// Neither image is modified. The native title bar is above the content.
import Foundation
import ImageIO
import CoreGraphics

let width = 1216, height = 780
let profile = CGColorSpace(name: CGColorSpace.sRGB)!
func pixels(_ path: String, scale: Int, title: Int) -> [UInt8] {
    let url = URL(fileURLWithPath: path)
    let source = CGImageSourceCreateWithURL(url as CFURL, nil)!
    let image = CGImageSourceCreateImageAtIndex(source, 0, nil)!
    precondition(image.width == width * scale && image.height == (height + title) * scale, path)
    var bytes = [UInt8](repeating: 0, count: width * height * 4)
    bytes.withUnsafeMutableBytes { block in
        let context = CGContext(data: block.baseAddress, width: width, height: height,
                                bitsPerComponent: 8, bytesPerRow: width * 4, space: profile,
                                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        context.interpolationQuality = .high
        context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height + title))
    }
    return bytes
}
let arguments = CommandLine.arguments
precondition(arguments.count > 2 && arguments.count % 2 == 1)
print("Image\tMean absolute error per channel [0,255]\tPixels with any channel difference >32 (%)")
for i in stride(from: 1, to: arguments.count, by: 2) {
    let reference = pixels(arguments[i], scale: 1, title: 0)
    let native = pixels(arguments[i+1], scale: 2, title: 32)
    var error = 0, above = 0
    for offset in stride(from: 0, to: reference.count, by: 4) {
        var largest = 0
        for channel in offset..<(offset+3) {
            let delta = abs(Int(reference[channel]) - Int(native[channel]))
            largest = max(largest, delta)
            error += delta
        }
        if largest > 32 { above += 1 }
    }
    let count = Double(width * height)
    let file = URL(fileURLWithPath: arguments[i+1]).lastPathComponent
    print(file, String(format:"%.3f", Double(error) / (count * 3)),
          String(format:"%.3f", Double(above) / count * 100), separator:"\t")
}
