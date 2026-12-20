import Foundation
import UIKit

/// A linear barcode as geometry, in modules (one thin bar = 1), computed by the app (see linearBars in
/// src/lib/barcode.ts). The box includes the quiet zone either side. The number is drawn separately, under the bars.
struct RetailBars: Codable, Hashable {
  let w: Double
  let h: Double
  /// [x, width, bottom] for each bar; all bars start at the top.
  let bars: [[Double]]
}

/// A card as the app shares it through the App Group (see src/widgets/ios.ts).
struct WidgetCard: Codable, Identifiable, Hashable {
  let id: String
  let name: String
  let color: String
  let fg: String
  let number: String
  let format: String
  let favorite: Int
  /// Linear codes (EAN/UPC, Code 128, Code 39, Codabar, ITF…): the bars to draw. 2D codes are drawn by Core Image.
  let bars: RetailBars?
  /// The number as printed under the barcode (grouped like the app).
  var display: String? = nil
  /// File name in the App Group's logos/ folder, and the logo's width ÷ height (the app copies them there).
  var logo: String? = nil
  var logoRatio: Double? = nil
  /// "circle", "rounded" or "rect": the card's choice, or the app's best guess. Older snapshots have none.
  var logoShape: String? = nil

  /// How the logo is framed (falls back to the app's guess: square-ish in a circle, wide in a rectangle, tall in a
  /// square).
  var shape: String {
    if let s = logoShape, ["circle", "rounded", "rect"].contains(s) { return s }
    let r = logoRatio ?? 1
    return r > 0.85 && r < 1.2 ? "circle" : r >= 1.2 ? "rect" : "rounded"
  }
  /// Filled square-ish frames (circle, rounded) rather than the logo's own proportions.
  var roundLogo: Bool { shape != "rect" }
  /// A logo this wide usually spells the name: shown on its own in the header (only when drawn whole).
  var wordmark: Bool { logo != nil && shape == "rect" && (logoRatio ?? 0) >= 1.8 }
  /// QR, Aztec, Data Matrix and PDF417 need the room: no number under them.
  var is2D: Bool { ["QR_CODE", "AZTEC", "DATA_MATRIX", "PDF_417"].contains(format) }
}

/// How the widgets look, as chosen in the app's Settings (see widgetPrefs in src/lib/settings.ts).
struct WidgetPrefs {
  /// "bleed" (colour around the barcode, out to the widget's top edges), "frame", "background" or "none".
  var border = "bleed"
  /// No longer a setting (the widgets use L.frameWidth); still read so older saved settings parse.
  var borderWidth: CGFloat = 6
  var showNumber = true
  /// No longer a setting (replaced by rows); still read so older saved settings parse.
  var favourites = 6
  /// Rows of cards under the barcode in the large widget (1–3).
  var rows = 2
  /// Most cards the list takes from (0 = all).
  var limit = 0
  /// "logos" (tiles: the logo alone on the card's colour; what the app sets) or "names" (logo and name per card).
  var list = "logos"
  /// "auto" (3 when every listed logo is square, else 2), or a fixed 1–3.
  var columns = "auto"

  static func load() -> WidgetPrefs {
    var prefs = WidgetPrefs()
    guard let json = UserDefaults(suiteName: Store.group)?.string(forKey: "prefs"),
          let data = json.data(using: .utf8),
          let raw = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    else { return prefs }
    if let v = raw["border"] as? String { prefs.border = v }
    if let v = raw["borderWidth"] as? Double { prefs.borderWidth = CGFloat(v) }
    if let v = raw["showNumber"] as? Bool { prefs.showNumber = v }
    if let v = raw["favourites"] as? Int { prefs.favourites = max(0, min(8, v)) }
    if let v = raw["rows"] as? Int { prefs.rows = max(1, min(3, v)) }
    if let v = raw["limit"] as? Int { prefs.limit = max(0, v) }
    if let v = raw["list"] as? String { prefs.list = v }
    if let v = raw["columns"] as? String { prefs.columns = v } else if let v = raw["columns"] as? Int { prefs.columns = String(v) }
    return prefs
  }
}

enum Store {
  static let group = "group.io.github.taaqif.stampcard"

  static func cards() -> [WidgetCard] {
    guard let json = UserDefaults(suiteName: group)?.string(forKey: "cards"),
          let data = json.data(using: .utf8),
          let cards = try? JSONDecoder().decode([WidgetCard].self, from: data)
    else { return [] }
    return cards
  }

  /// A card's logo, scaled down to what the widget needs (widgets have a small memory budget).
  static func logo(_ card: WidgetCard, maxSide: CGFloat = 160) -> UIImage? {
    guard let name = card.logo,
          let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group),
          let image = UIImage(contentsOfFile: dir.appendingPathComponent("logos").appendingPathComponent(name).path)
    else { return nil }
    let scale = min(1, maxSide / max(image.size.width, image.size.height))
    if scale >= 1 { return image }
    return image.preparingThumbnail(of: CGSize(width: image.size.width * scale, height: image.size.height * scale)) ?? image
  }

  static func card(id: String?) -> WidgetCard? {
    let all = cards()
    if let id, let match = all.first(where: { $0.id == id }) { return match }
    return all.first
  }
}
