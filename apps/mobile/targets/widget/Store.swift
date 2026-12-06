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
