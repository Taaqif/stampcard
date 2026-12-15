import Foundation

/// A card as the app shares it through the App Group (see src/widgets/ios.ts).
struct WidgetCard: Codable, Identifiable, Hashable {
  let id: String
  let name: String
  let color: String
  let fg: String
  let number: String
  let format: String
  let favorite: Int
}

/// How the widgets look, as chosen in the app's Settings (see widgetPrefs in src/lib/settings.ts).
struct WidgetPrefs {
  /// "bleed" (colour around the barcode, out to the widget's top edges), "frame", "background" or "none".
  var border = "bleed"
  var borderWidth: CGFloat = 6
  var showNumber = true
  var favourites = 6

  static func load() -> WidgetPrefs {
    var prefs = WidgetPrefs()
    guard let json = UserDefaults(suiteName: Store.group)?.string(forKey: "prefs"),
          let data = json.data(using: .utf8),
          let raw = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    else { return prefs }
    if let v = raw["border"] as? String { prefs.border = v }
    if let v = raw["borderWidth"] as? Double { prefs.borderWidth = CGFloat(v) }
    if let v = raw["showNumber"] as? Bool { prefs.showNumber = v }
    if let v = raw["favourites"] as? Int { prefs.favourites = max(0, min(6, v)) }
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

  static func card(id: String?) -> WidgetCard? {
    let all = cards()
    if let id, let match = all.first(where: { $0.id == id }) { return match }
    return all.first
  }
}
