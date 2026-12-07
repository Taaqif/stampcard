import AppIntents
import SwiftUI
import WidgetKit

// MARK: - Choosing a card (long-press the widget → Edit Widget)

struct CardEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = "Card"
  static var defaultQuery = CardQuery()
  let id: String
  let name: String
  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct CardQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [CardEntity] {
    Store.cards().filter { identifiers.contains($0.id) }.map { CardEntity(id: $0.id, name: $0.name) }
  }
  func suggestedEntities() async throws -> [CardEntity] {
    Store.cards().map { CardEntity(id: $0.id, name: $0.name) }
  }
}

struct PickCardIntent: WidgetConfigurationIntent {
  static var title: LocalizedStringResource = "Pick a card"
  static var description = IntentDescription("The card this widget shows.")
  @Parameter(title: "Card") var card: CardEntity?
}

// MARK: - Timeline

struct CardEntry: TimelineEntry {
  let date: Date
  let card: WidgetCard?
}

struct CardProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> CardEntry {
    CardEntry(date: .now, card: WidgetCard(id: "", name: "Bean & Bloom", color: "#6F4E37", fg: "#ffffff", number: "BB-20417733", format: "QR_CODE", favorite: 1))
  }
  func snapshot(for configuration: PickCardIntent, in context: Context) async -> CardEntry {
    CardEntry(date: .now, card: Store.card(id: configuration.card?.id) ?? placeholder(in: context).card)
  }
  func timeline(for configuration: PickCardIntent, in context: Context) async -> Timeline<CardEntry> {
    // The app reloads widgets whenever cards change, so no schedule is needed.
    Timeline(entries: [CardEntry(date: .now, card: Store.card(id: configuration.card?.id))], policy: .never)
  }
}

struct ListEntry: TimelineEntry {
  let date: Date
  let cards: [WidgetCard]
  let shown: WidgetCard?
}

/// Favourites, or every card when none are favourites; the shown one is the card last tapped in the widget.
func listEntry() -> ListEntry {
  let all = Store.cards()
  let favourites = all.filter { $0.favorite == 1 }
  let cards = favourites.isEmpty ? all : favourites
  let stored = UserDefaults(suiteName: Store.group)?.string(forKey: "shown")
  let shown = cards.first(where: { $0.id == stored }) ?? cards.first
  return ListEntry(date: .now, cards: cards, shown: shown)
}

struct ListProvider: TimelineProvider {
  func placeholder(in context: Context) -> ListEntry { ListEntry(date: .now, cards: [], shown: nil) }
  func getSnapshot(in context: Context, completion: @escaping (ListEntry) -> Void) { completion(listEntry()) }
  func getTimeline(in context: Context, completion: @escaping (Timeline<ListEntry>) -> Void) {
    completion(Timeline(entries: [listEntry()], policy: .never))
  }
}

/// Tapping a card in the Wallet widget shows its barcode there (interactive widget, iOS 17); WidgetKit reloads after.
struct ShowCardIntent: AppIntent {
  static var title: LocalizedStringResource = "Show card"
  static var isDiscoverable: Bool = false
  @Parameter(title: "Card") var cardId: String

  init() {}
  init(cardId: String) { self.cardId = cardId }

  func perform() async throws -> some IntentResult {
    UserDefaults(suiteName: Store.group)?.set(cardId, forKey: "shown")
    return .result()
  }
}

func cardURL(_ card: WidgetCard) -> URL { URL(string: "stampcard://card/\(card.id)")! }

// MARK: - Views

struct Palette {
  let bg: Color, fg: Color, chip: Color, chipFg: Color, chipOn: Color, chipOnFg: Color
  init(_ scheme: ColorScheme) {
    let dark = scheme == .dark
    bg = Color(hex: dark ? "#0F1115" : "#ffffff")
    fg = Color(hex: dark ? "#ffffff" : "#0F1115")
    chip = Color(hex: dark ? "#1d1f26" : "#f1f1f3")
    chipFg = Color(hex: dark ? "#f4f4f5" : "#0F1115")
    chipOn = Color(hex: dark ? "#f5f3f0" : "#0F1115")
    chipOnFg = Color(hex: dark ? "#0F1115" : "#ffffff")
  }
}

struct Initial: View {
  let card: WidgetCard
  let size: CGFloat
  var body: some View {
    Text(String(card.name.trimmingCharacters(in: .whitespaces).prefix(1)).uppercased())
      .font(.system(size: size * 0.45, weight: .black))
      .foregroundStyle(Color(hex: card.fg))
      .frame(width: size, height: size)
      .background(Color(hex: card.color), in: Circle())
  }
}

struct WidgetHeader: View {
  let card: WidgetCard
  let p: Palette
  let badge: Bool
  var body: some View {
    HStack(spacing: 10) {
      Initial(card: card, size: 28)
      Text(card.name)
        .font(.system(size: 15, weight: .bold))
        .foregroundStyle(p.fg)
        .lineLimit(1)
      Spacer(minLength: 4)
      if badge {
        Text("Stamp Card")
          .font(.system(size: 13, weight: .black))
          .tracking(-0.3)
          .foregroundStyle(Color(hex: "#0F1115"))
          .padding(.horizontal, 10)
          .padding(.vertical, 6)
          .background(Color(hex: "#F27655"), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
      }
    }
  }
}

/// The barcode on white; formats Core Image can't draw show the number instead.
struct BarcodePanel: View {
  let card: WidgetCard
  var body: some View {
    Group {
      if let image = BarcodeImage.make(format: card.format, value: card.number) {
        Image(uiImage: image)
          .interpolation(.none)
          .resizable()
          .aspectRatio(contentMode: .fit)
          .padding(12)
      } else {
        Text(card.number)
          .font(.system(size: 20, weight: .bold, design: .monospaced))
          .foregroundStyle(.black)
          .lineLimit(1)
          .minimumScaleFactor(0.5)
          .padding(12)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(.white, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
  }
}

struct CardChip: View {
  let card: WidgetCard
  let on: Bool
  let p: Palette
  var body: some View {
    Button(intent: ShowCardIntent(cardId: card.id)) {
      HStack(spacing: 10) {
        Text(String(card.name.trimmingCharacters(in: .whitespaces).prefix(1)).uppercased())
          .font(.system(size: 16, weight: .black))
          .foregroundStyle(Color(hex: card.fg))
          .frame(width: 44)
          .frame(maxHeight: .infinity)
          .background(Color(hex: card.color))
        Text(card.name)
          .font(.system(size: 13, weight: .bold))
          .foregroundStyle(on ? p.chipOnFg : p.chipFg)
          .lineLimit(1)
        Spacer(minLength: 0)
      }
      .frame(height: 36)
      .background(on ? p.chipOn : p.chip)
      .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
    .buttonStyle(.plain)
  }
}

struct CardWidgetView: View {
  let entry: CardEntry
  @Environment(\.widgetFamily) var family
  @Environment(\.colorScheme) var scheme

  var body: some View {
    let p = Palette(scheme)
    if let card = entry.card {
      VStack(spacing: 10) {
        WidgetHeader(card: card, p: p, badge: family != .systemSmall)
        BarcodePanel(card: card)
      }
      .containerBackground(for: .widget) { p.bg }
      .widgetURL(cardURL(card))
    } else {
      VStack(spacing: 6) {
        Text("No cards yet").font(.system(size: 15, weight: .bold)).foregroundStyle(p.fg)
        Text("Add one in Stamp Card").font(.system(size: 12)).foregroundStyle(.secondary)
      }
      .containerBackground(for: .widget) { p.bg }
    }
  }
}

struct ListWidgetView: View {
  let entry: ListEntry
  @Environment(\.widgetFamily) var family
  @Environment(\.colorScheme) var scheme

  var body: some View {
    let p = Palette(scheme)
    if let shown = entry.shown {
      // Large: two rows of cards under the barcode; medium has room for the barcode only.
      let chips = Array(entry.cards.prefix(family == .systemLarge ? 4 : 0))
      let rows = stride(from: 0, to: chips.count, by: 2).map { Array(chips[$0 ..< min($0 + 2, chips.count)]) }
      VStack(spacing: 10) {
        Link(destination: cardURL(shown)) {
          VStack(spacing: 10) {
            WidgetHeader(card: shown, p: p, badge: true)
            BarcodePanel(card: shown)
          }
        }
        ForEach(rows, id: \.self) { row in
          HStack(spacing: 8) {
            ForEach(row) { card in CardChip(card: card, on: card.id == shown.id, p: p) }
            if row.count < 2 { Color.clear.frame(maxWidth: .infinity, maxHeight: 1) }
          }
        }
      }
      .containerBackground(for: .widget) { p.bg }
    } else {
      VStack(spacing: 6) {
        Text("No cards yet").font(.system(size: 15, weight: .bold)).foregroundStyle(p.fg)
        Text("Add one in Stamp Card").font(.system(size: 12)).foregroundStyle(.secondary)
      }
      .containerBackground(for: .widget) { p.bg }
      .widgetURL(URL(string: "stampcard://new")!)
    }
  }
}

// MARK: - Widgets

struct CardWidget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: "Card", intent: PickCardIntent.self, provider: CardProvider()) { entry in
      CardWidgetView(entry: entry)
    }
    .configurationDisplayName("Card")
    .description("One card, ready to scan.")
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}

struct FavouritesWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Favourites", provider: ListProvider()) { entry in
      ListWidgetView(entry: entry)
    }
    .configurationDisplayName("Wallet")
    .description("Your favourite cards: tap one to show its barcode.")
    .supportedFamilies([.systemMedium, .systemLarge])
  }
}

@main
struct StampCardWidgets: WidgetBundle {
  var body: some Widget {
    CardWidget()
    FavouritesWidget()
  }
}
