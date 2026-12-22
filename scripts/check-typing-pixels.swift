import CoreGraphics
import Foundation
import ImageIO

let width = 1512
let height = 875
let profile = CGColorSpace(name: CGColorSpace.sRGB)!
func pixels(_ path: String, scale: Int, title: Int) -> [UInt8] {
  let url = URL(fileURLWithPath: path)
  let source = CGImageSourceCreateWithURL(url as CFURL, nil)!
  let image = CGImageSourceCreateImageAtIndex(source, 0, nil)!
  precondition(image.width == width * scale && image.height == (height + title) * scale, path)
  var bytes = [UInt8](repeating: 0, count: width * height * 4)
  bytes.withUnsafeMutableBytes { block in
    let context = CGContext(
      data: block.baseAddress, width: width, height: height,
      bitsPerComponent: 8, bytesPerRow: width * 4, space: profile,
      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height + title))
  }
  return bytes
}
// Weight only the departure from the background of each cell. Otherwise
// matching blank areas would make even missing particles look accurate.
struct Sample {
  var x = 0.0, y = 0.0, mass = 0.0, xx = 0.0, yy = 0.0
  var radius: Double { sqrt(max(0, (xx + yy) / mass - pow(x / mass, 2) - pow(y / mass, 2))) }
  mutating func add(_ weight: Double, _ px: Double, _ py: Double) {
    mass += weight
    x += px * weight
    y += py * weight
    xx += px * px * weight
    yy += py * py * weight
  }
}
func measure(_ bytes: [UInt8], _ row: Int, _ col: Int) -> Sample {
  let left = 168 + 164 * col
  let top = 75 + 159 * row
  let bg = (top * width + left + 6) * 4
  var sample = Sample()
  for y in 2..<157 {
    for x in 2..<162 {
      let i = ((y + top) * width + x + left) * 4
      var weight = 0
      for k in 0..<3 { weight += abs(Int(bytes[i + k]) - Int(bytes[bg + k])) }
      if weight > 6 { sample.add(Double(weight) / 765, Double(x), Double(y)) }
    }
  }
  return sample
}
let root = CommandLine.arguments[1] + "/"
var compared = 0
var skipped = 0
var worstPosition = 0.0
var worstRadius = 0.0
for name in ["light", "dark"] {
  let ref = pixels(root + "ew-" + name + ".png", scale: 1, title: 0)
  let app = pixels(root + name + ".png", scale: 1, title: 0)
  print("theme effect ms reference-contrast NSH-contrast center-delta radius-delta")
  for (r, kind) in ["splash", "ripple", "mist", "fire", "cheer"].enumerated() {
    for (c, t) in [0, 50, 120, 200, 350, 500, 750, 1000].enumerated() {
      let a = measure(ref, r, c)
      let b = measure(app, r, c)
      if t == 1000 { precondition(a.mass == 0 && b.mass == 0) }
      if a.mass < 0.5 && b.mass < 0.5 {
        skipped += 1
        continue
      }
      precondition(a.mass > 0 && b.mass > 0, "missing frame")
      compared += 1
      let delta = hypot(a.x / a.mass - b.x / b.mass, a.y / a.mass - b.y / b.mass)
      worstPosition = max(worstPosition, delta)
      worstRadius = max(worstRadius, abs(a.radius - b.radius))
      print(
        name, kind, t,
        String(format: "%.2f %.2f %.2f %.2f", a.mass, b.mass, delta, abs(a.radius - b.radius)))
    }
  }
}
print(
  "compared", compared, "below threshold", skipped, "max center delta", worstPosition,
  "max radius delta", worstRadius)
