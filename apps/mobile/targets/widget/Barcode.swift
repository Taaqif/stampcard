import CoreImage.CIFilterBuiltins
import SwiftUI
import UIKit

/// Barcodes Core Image can draw natively. Other formats show the number instead (tap opens the full card).
enum BarcodeImage {
  static func make(format: String, value: String) -> UIImage? {
    let data = Data(value.utf8)
    let filter: CIFilter
    switch format {
    case "QR_CODE":
      let f = CIFilter.qrCodeGenerator()
      f.message = data
      f.correctionLevel = "M"
      filter = f
    case "CODE_128":
      let f = CIFilter.code128BarcodeGenerator()
      f.message = Data(value.utf8)
      f.quietSpace = 0
      filter = f
    case "PDF_417":
      let f = CIFilter.pdf417BarcodeGenerator()
      f.message = data
      filter = f
    case "AZTEC":
      let f = CIFilter.aztecCodeGenerator()
      f.message = data
      filter = f
    default:
      return nil
    }
    guard let output = filter.outputImage else { return nil }
    let scaled = output.transformed(by: CGAffineTransform(scaleX: 8, y: 8))
    guard let cg = CIContext().createCGImage(scaled, from: scaled.extent) else { return nil }
    return UIImage(cgImage: cg)
  }
}

extension Color {
  init(hex: String) {
    var v: UInt64 = 0
    Scanner(string: hex.replacingOccurrences(of: "#", with: "")).scanHexInt64(&v)
    self.init(red: Double((v >> 16) & 0xff) / 255, green: Double((v >> 8) & 0xff) / 255, blue: Double(v & 0xff) / 255)
  }
}
