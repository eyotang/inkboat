// Read captured NSH windows at 1 point per pixel without changing the files.
import Foundation
import CoreGraphics
import ImageIO

let folder = URL(fileURLWithPath: CommandLine.arguments[1])
let width = 1512, height = 875
func pixels(_ scene: String) -> [UInt8] {
    let file = folder.appendingPathComponent(scene + ".png")
    let source = CGImageSourceCreateWithURL(file as CFURL, nil)!
    let image = CGImageSourceCreateImageAtIndex(source, 0, nil)!
    precondition(image.width == width && image.height == height)
    var bytes = [UInt8](repeating: 0, count: width * height)
    bytes.withUnsafeMutableBytes { raw in
        let ctx = CGContext(data: raw.baseAddress, width: width, height: height,
                            bitsPerComponent: 8, bytesPerRow: width,
                            space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0)!
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    }
    return bytes
}
for scene in ["fourteen","gapless","fifteen","wrapped"] {
    let img = pixels(scene)
    var lines = [Int]()
    var rows = [Int]()
    var last = -100
    for y in 190..<841 {
        // Lines extend across the column. Their contrast is visible across
        // blank paper even on rows that contain a long sentence.
        let dark = (502..<1229).filter { x in img[y * width + x] < 136 }.count
        let rule = (502..<1229).filter { x in
            Int(img[(y-2) * width + x]) - Int(img[y * width + x]) > 15
        }.count
        if dark < 6 && rule > 400 && (lines.last ?? 0) < y-2 { lines.append(y) }
        if dark > 6 {
            if y-last>6 {rows.append(y)}
            last=y
        }
    }
    print(scene,"lines",lines.prefix(20),"rows",rows)
    let stride = scene == "fourteen" ? 2 : 1
    let offsets = rows.enumerated().compactMap { index, row -> Int? in
        let rule = index * stride
        return rule < lines.count ? lines[rule] - row : nil
    }
    print("offsets",offsets)
    let isSmall = scene == "fourteen" || scene == "gapless"
    let target = isSmall ? 16.5 : 18.0
    precondition(offsets.count >= (scene == "fourteen" ? 13 : scene == "wrapped" ? 16 : 20))
    precondition(offsets.allSatisfy { abs(Double($0) - target) <= 1 }, scene + " ink offset")
    if scene != "wrapped" {
        let line = isSmall ? 24.5 : 26.5
        precondition(lines.enumerated().allSatisfy { i, y in
            abs(Double(y - lines[0]) - Double(i) * line) <= 0.5
        }, scene + " grid spacing")
    }
}
