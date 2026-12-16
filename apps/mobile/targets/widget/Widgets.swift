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
    CardEntry(date: .now, card: WidgetCard(id: "", name: "Bean & Bloom", color: "#6F4E37", fg: "#ffffff", number: "BB-20417733", format: "QR_CODE", favorite: 1, bars: nil))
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
  /// `card`: the widget takes that card's colours (the "Whole widget" border setting).
  init(_ scheme: ColorScheme, card: WidgetCard? = nil) {
    let dark = scheme == .dark
    bg = card.map { Color(hex: $0.color) } ?? Color(hex: dark ? "#0F1115" : "#ffffff")
    fg = card.map { Color(hex: $0.fg) } ?? Color(hex: dark ? "#ffffff" : "#0F1115")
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

/// The card's logo like the app draws it: square logos in a circle, wide or tall ones whole in a box of their own
/// shape (at most `maxRatio` times `size` wide). No logo: the initial.
struct LogoBadge: View {
  let card: WidgetCard
  let size: CGFloat
  var maxRatio: CGFloat = 2.2

  var body: some View {
    if let image = Store.logo(card) {
      if card.roundLogo {
        Image(uiImage: image)
          .resizable()
          .scaledToFill()
          .frame(width: size, height: size)
          .background(.white)
          .clipShape(Circle())
      } else {
        // A box exactly the logo's shape, no padding: white round a logo with its own background read as a border.
        // (White only shows behind see-through logos.)
        let ratio = CGFloat(max(card.logoRatio ?? 1, 0.1))
        let w = min(size * max(1, maxRatio), size * ratio)
        let h = w / ratio
        Image(uiImage: image)
          .resizable()
          .frame(width: w, height: h)
          .background(.white)
          .clipShape(RoundedRectangle(cornerRadius: min(w, h) * 0.24, style: .continuous))
      }
    } else {
      Initial(card: card, size: size)
    }
  }
}

struct WidgetHeader: View {
  let card: WidgetCard
  let fg: Color
  let badge: Bool
  var body: some View {
    HStack(spacing: 10) {
      LogoBadge(card: card, size: 28)
      Text(card.name)
        .font(.system(size: 15, weight: .bold))
        .foregroundStyle(fg)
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

/// The barcode on white with its number centred underneath; formats Core Image can't draw show the number alone.
/// `border`: a coloured frame around it.
struct BarcodePanel: View {
  let card: WidgetCard
  var border: Color? = nil
  var borderWidth: CGFloat = 0
  var showNumber = true

  var body: some View {
    let image = BarcodeImage.make(format: card.format, value: card.number)
    VStack(spacing: 6) {
      if let bars = card.bars {
        // EAN/UPC: Core Image can't draw these, so they are drawn from the app's geometry.
        RetailBarcode(code: bars)
        if showNumber { NumberLine(card: card) }
      } else if let image {
        Image(uiImage: image)
          .interpolation(.none)
          .resizable()
          .aspectRatio(contentMode: .fit)
        // Code 128 has no digits of its own. Square codes (QR, Aztec) keep the room.
        if showNumber && card.format == "CODE_128" { NumberLine(card: card) }
      } else {
        Text(card.number)
          .font(.system(size: 20, weight: .bold, design: .monospaced))
          .foregroundStyle(.black)
          .lineLimit(1)
          .minimumScaleFactor(0.5)
      }
    }
    // Never to the edge: space either side of the barcode.
    .padding(.horizontal, 12)
    .padding(.vertical, 12)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(.white, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    .padding(borderWidth)
    .background(border ?? Color.clear, in: RoundedRectangle(cornerRadius: 20 + borderWidth, style: .continuous))
  }
}

struct NumberLine: View {
  let card: WidgetCard
  var body: some View {
    Text(card.number)
      .font(.system(size: 12, weight: .bold, design: .monospaced))
      .foregroundStyle(.black)
      .lineLimit(1)
      .minimumScaleFactor(0.5)
  }
}

/// An EAN/UPC drawn from the app's geometry: the bars, with the long guard bars. (The number goes underneath.)
struct RetailBarcode: View {
  let code: RetailBars

  var body: some View {
    Canvas { context, size in
      let unit = min(size.width / code.w, size.height / code.h)
      let originX = (size.width - code.w * unit) / 2
      let originY = (size.height - code.h * unit) / 2
      for bar in code.bars where bar.count == 3 {
        let rect = CGRect(x: originX + bar[0] * unit, y: originY, width: bar[1] * unit, height: bar[2] * unit)
        context.fill(Path(rect), with: .color(.black))
      }
    }
    .aspectRatio(code.w / code.h, contentMode: .fit)
  }
}

/// A card in the list: its logo on its own colour, then the name. Tap shows its barcode.
struct CardChip: View {
  let card: WidgetCard
  let on: Bool
  let p: Palette
  var body: some View {
    Button(intent: ShowCardIntent(cardId: card.id)) {
      HStack(spacing: 10) {
        LogoBadge(card: card, size: 26, maxRatio: 36 / 26)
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

/// A card as a tile: its own colour with the logo centred (wide logos as wide as the tile allows), or its name
/// when it has no logo. The shown card is outlined. Tap shows its barcode.
struct CardTile: View {
  let card: WidgetCard
  let on: Bool
  let p: Palette
  var body: some View {
    Button(intent: ShowCardIntent(cardId: card.id)) {
      Group {
        if card.logo != nil {
          LogoBadge(card: card, size: 28, maxRatio: 6)
        } else {
          Text(card.name)
            .font(.system(size: 13, weight: .bold))
            .foregroundStyle(Color(hex: card.fg))
            .lineLimit(1)
            .padding(.horizontal, 8)
        }
      }
      .frame(maxWidth: .infinity)
      .frame(height: 36)
      .background(Color(hex: card.color))
      .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
      .overlay {
        if on { RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(p.fg, lineWidth: 2.5) }
      }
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
        WidgetHeader(card: card, fg: p.fg, badge: family != .systemSmall)
        BarcodePanel(card: card, showNumber: WidgetPrefs.load().showNumber)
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
    let prefs = WidgetPrefs.load()
    let p = Palette(scheme, card: prefs.border == "background" ? entry.shown : nil)
    if let shown = entry.shown {
      // Large: rows of cards under the barcode (as many as the settings allow); medium has room for the barcode only.
      let chips = Array(entry.cards.prefix(family == .systemLarge ? prefs.favourites : 0))
      // Columns: auto = 3 when every listed logo is square (names stay readable beside a small badge), else 2.
      let allSquare = chips.allSatisfy { $0.logo == nil || $0.roundLogo }
      let cols = prefs.columns == "auto" ? (allSquare ? 3 : 2) : max(1, min(3, Int(prefs.columns) ?? 2))
      let rows = stride(from: 0, to: chips.count, by: cols).map { Array(chips[$0 ..< min($0 + cols, chips.count)]) }
      let tiles = prefs.list == "logos"
      // This widget turns the system margins off (see FavouritesWidget) so the colour can reach its edges.
      let margin: CGFloat = 16
      let bleed = prefs.border == "bleed"
      let edge = bleed ? prefs.borderWidth + 8 : margin
      let frame: CGFloat = prefs.border == "frame" ? prefs.borderWidth : 0
      let curve: CGFloat = bleed && !rows.isEmpty ? 24 : 0
      VStack(spacing: 0) {
        Link(destination: cardURL(shown)) {
          VStack(spacing: 10) {
            WidgetHeader(card: shown, fg: bleed ? Color(hex: shown.fg) : p.fg, badge: true)
            BarcodePanel(
              card: shown,
              border: frame > 0 ? Color(hex: shown.color) : nil,
              borderWidth: frame,
              showNumber: prefs.showNumber
            )
          }
          .padding(.horizontal, edge)
          .padding(.top, edge)
          .padding(.bottom, bleed || rows.isEmpty ? edge : 0)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          .background(bleed ? Color(hex: shown.color) : Color.clear)
          .clipShape(UnevenRoundedRectangle(bottomLeadingRadius: curve, bottomTrailingRadius: curve, style: .continuous))
        }
        if !rows.isEmpty {
          VStack(spacing: 8) {
            ForEach(rows, id: \.self) { row in
              HStack(spacing: 8) {
                ForEach(row) { card in
                  if tiles {
                    CardTile(card: card, on: card.id == shown.id, p: p)
                  } else {
                    CardChip(card: card, on: card.id == shown.id, p: p)
                  }
                }
                // Keep a short last row's cards the same width as the rest.
                ForEach(row.count ..< cols, id: \.self) { _ in Color.clear.frame(maxWidth: .infinity, maxHeight: 1) }
              }
            }
          }
          .padding(.horizontal, margin)
          .padding(.top, 10)
          .padding(.bottom, margin)
        }
      }
      .containerBackground(for: .widget) { p.bg }
    } else {
      VStack(spacing: 6) {
        Text("No cards yet").font(.system(size: 15, weight: .bold)).foregroundStyle(p.fg)
        Text("Add one in Stamp Card").font(.system(size: 12)).foregroundStyle(.secondary)
      }
      .padding(16)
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
    .contentMarginsDisabled()
  }
}

@main
struct StampCardWidgets: WidgetBundle {
  var body: some Widget {
    CardWidget()
    FavouritesWidget()
  }
}
