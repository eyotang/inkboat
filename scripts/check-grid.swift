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
let none = pixels("none")
func ink(_ data: [UInt8], _ x: Int, _ y: Int) -> Int {
    return Int(data[y * width + x])
}
let standard = pixels("dashed")
for scene in ["none","solid","dashed","scrolled","small","large","taller","larger","gapless","off"] {
    let img = pixels(scene)
    let retina = CommandLine.arguments.contains("--retina") && ["taller","larger","gapless","off"].contains(scene)
    var lines = [Int]()
    var rows = [Int]()
    var last = -100
    for y in 96..<842 {
        let count = (1040..<1150).filter { x in ink(none,x,y) - ink(img,x,y) > 24 }.count
        if count >= 38 && (!retina || y - (lines.last ?? 0) > 2) { lines.append(y) }
        if y > 186 {
            let dark = (590..<780).filter { x in ink(img,x,y) < 136 }.count
            if dark > 6 {
                if y - last > 6 { rows.append(y) }
                last = y
            }
        }
    }
    print(scene,"lines",lines.prefix(5),"count",lines.count,"rows",rows.prefix(7))
    let step = scene == "taller" ? 30 : (["larger","gapless","off"].contains(scene) ? 32 : 29)
    let start = scene == "scrolled" ? 109 : (step == 32 ? 227 : 193 + step)
    let visible = scene != "none" && scene != "off"
    let leading = Double(step) + (retina ? 0.5 : 0.0)
    let expected = visible ? stride(from: Double(start) + (retina ? 0.5 : 0), to: 842, by: leading).map { Int($0) } : []
    precondition(lines == expected, scene + " grid offset or count")
    let spacing = ["gapless","off"].contains(scene) ? leading : 2 * leading
    precondition(rows.count >= 8 && rows.enumerated().allSatisfy { i, y in
        abs(Double(y - rows[0]) - Double(i) * spacing) <= 1
    }, scene + " paragraph spacing")
    if scene == "large" || scene == "small" {
        var delta = 0, total = 0
        for y in 194..<830 {
            for x in 585..<1130 {
                let old = ink(standard,x,y) < 136
                let new = ink(img,x,y) < 136
                if old != new { delta += 1 }
                if old { total += 1 }
            }
        }
        print("manuscript ink mask changes", delta, "of", total)
        precondition(total > 10000 && delta == 0, scene + " changed manuscript ink")
    }
    if let y = lines.dropFirst(retina ? 1 : 0).first {
        let seq=(1040..<1100).map { x in ink(none,x,y) - ink(img,x,y) > 24 ? "1":"0" }.joined()
        print(seq)
        let pattern = scene == "solid" ? "111111111111" : "001111110000"
        precondition(seq == String(repeating: pattern, count: 5), scene + " dash pattern")
    }
}
