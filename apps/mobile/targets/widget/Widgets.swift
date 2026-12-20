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

// MARK: - Wallet: its own look (long-press the widget → Edit Widget), like Android's widget settings

enum LookOption: String, AppEnum {
  case app, colourTop, wholeWidget, plain
  static var typeDisplayRepresentation: TypeDisplayRepresentation = "Border"
  static var caseDisplayRepresentations: [LookOption: DisplayRepresentation] = [
    .app: "Same as the app",
    .colourTop: "Colour top",
    .wholeWidget: "Whole widget",
    .plain: "None",
  ]
  /// The app's name for it (WidgetPrefs.border), or nil for the app's own setting.
  var border: String? {
    switch self {
    case .app: return nil
    case .colourTop: return "bleed"
    case .wholeWidget: return "background"
    case .plain: return "none"
    }
  }
}

enum ColumnsOption: String, AppEnum {
  case app, auto, two, three, four
  static var typeDisplayRepresentation: TypeDisplayRepresentation = "Columns"
  static var caseDisplayRepresentations: [ColumnsOption: DisplayRepresentation] = [
    .app: "Same as the app", .auto: "Auto", .two: "2", .three: "3", .four: "4",
  ]
}

enum NumberOption: String, AppEnum {
  case app, show, hide
  static var typeDisplayRepresentation: TypeDisplayRepresentation = "Number"
  static var caseDisplayRepresentations: [NumberOption: DisplayRepresentation] = [
    .app: "Same as the app", .show: "Show", .hide: "Hide",
  ]
}

struct WalletIntent: WidgetConfigurationIntent {
  static var title: LocalizedStringResource = "Cards widget"
  static var description = IntentDescription("How this widget looks. Leave a setting on “Same as the app” to follow Settings → Cards widget.")
  @Parameter(title: "Border", default: .app) var look: LookOption
  @Parameter(title: "Rows of cards (1–3)") var rows: Int?
  @Parameter(title: "Columns", default: .app) var columns: ColumnsOption
  @Parameter(title: "Number under the barcode", default: .app) var number: NumberOption
}

extension WidgetPrefs {
  /// The app's settings with this widget's own choices on top.
  func applying(_ i: WalletIntent) -> WidgetPrefs {
    var p = self
    if let b = i.look.border { p.border = b }
    if let n = i.rows { p.rows = max(1, min(3, n)) }
    switch i.columns {
    case .app: break
    case .auto: p.columns = "auto"
    case .two: p.columns = "2"
    case .three: p.columns = "3"
    case .four: p.columns = "4"
    }
    switch i.number {
    case .app: break
    case .show: p.showNumber = true
    case .hide: p.showNumber = false
    }
    return p
  }
}

struct ListEntry: TimelineEntry {
  let date: Date
  let cards: [WidgetCard]
  let shown: WidgetCard?
  let prefs: WidgetPrefs
}

/// Every card in the app's order (favourites first, then the rest, each in the user's sort: the snapshot is
/// written that way); the shown one is the card last tapped in the widget.
func listEntry(_ intent: WalletIntent?) -> ListEntry {
  let cards = Store.cards()
  let stored = UserDefaults(suiteName: Store.group)?.string(forKey: "shown")
  let shown = cards.first(where: { $0.id == stored }) ?? cards.first
  let prefs = intent.map { WidgetPrefs.load().applying($0) } ?? WidgetPrefs.load()
  return ListEntry(date: .now, cards: cards, shown: shown, prefs: prefs)
}

/// Made-up cards for the widget gallery and the loading placeholder, so the picker shows what the widget looks like
/// (same stores as the web's widget lab and the Card widget's placeholder).
let sampleCards: [WidgetCard] = [
  WidgetCard(id: "s1", name: "Bean & Bloom", color: "#6F4E37", fg: "#ffffff", number: "BB-20417733", format: "QR_CODE", favorite: 1, bars: nil),
  WidgetCard(id: "s2", name: "Fresh Market", color: "#1F8A4C", fg: "#ffffff", number: "9310072004126", format: "QR_CODE", favorite: 1, bars: nil),
  WidgetCard(id: "s3", name: "Velo Gym", color: "#E11D48", fg: "#ffffff", number: "VG00451278", format: "QR_CODE", favorite: 1, bars: nil),
  WidgetCard(id: "s4", name: "Northside Library", color: "#1E3A8A", fg: "#ffffff", number: "21987000345612", format: "QR_CODE", favorite: 0, bars: nil),
  WidgetCard(id: "s5", name: "Petal Pharmacy", color: "#F9A8D4", fg: "#000000", number: "PP-88120", format: "QR_CODE", favorite: 0, bars: nil),
  WidgetCard(id: "s6", name: "Fuel Stop", color: "#FACC15", fg: "#000000", number: "6008123456789012", format: "QR_CODE", favorite: 0, bars: nil),
]

struct ListProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> ListEntry {
    ListEntry(date: .now, cards: sampleCards, shown: sampleCards.first, prefs: WidgetPrefs())
  }
  func snapshot(for configuration: WalletIntent, in context: Context) async -> ListEntry {
    // In the widget gallery with no cards yet: show the sample cards rather than an empty widget.
    let entry = listEntry(configuration)
    return context.isPreview && entry.cards.isEmpty ? placeholder(in: context) : entry
  }
  func timeline(for configuration: WalletIntent, in context: Context) async -> Timeline<ListEntry> {
    // The app reloads widgets whenever cards or settings change, so no schedule is needed.
    Timeline(entries: [listEntry(configuration)], policy: .never)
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

// MARK: - Look (the same numbers as WIDGET_STYLE in src/widgets/android/widgets.tsx)

enum L {
  /// Space between the widget's edge and its content.
  static let pad: CGFloat = 8
  /// Corners of the coloured area (colour top) where it meets the list; frame corners.
  static let bleedRadius: CGFloat = 18.5
  static let panelRadius: CGFloat = 20
  /// Between the barcode and the list; under the list.
  static let gap: CGFloat = 16
  static let bottomPad: CGFloat = 12
  /// Card tiles.
  static let rowHeight: CGFloat = 41
  static let rowGap: CGFloat = 5
  static let maxRows = 3
  static let tileInset: CGFloat = 4
  /// Header: the shown card's logo and name over its barcode.
  static let headerHeight: CGFloat = 40
  static let headerLogo: CGFloat = 22
  static let headerName: CGFloat = 15
  static let headerPadX: CGFloat = 6
  /// The coloured border round the barcode (fixed: not a setting).
  static let frameWidth: CGFloat = 6
  /// The stamp mark at the end of the header (in the barcode panel's corner when there's no header).
  static let headerStamp: CGFloat = 26
  static let stampSize: CGFloat = 28
  static let stampInset: CGFloat = 4
}

// MARK: - Views

struct Palette {
  let bg: Color, fg: Color
  /// `card`: the widget takes that card's colours (the "Whole widget" border).
  init(_ scheme: ColorScheme, card: WidgetCard? = nil) {
    let dark = scheme == .dark
    bg = card.map { Color(hex: $0.color) } ?? Color(hex: dark ? "#0F1115" : "#ffffff")
    fg = card.map { Color(hex: $0.fg) } ?? Color(hex: dark ? "#ffffff" : "#0F1115")
  }
}

struct Initial: View {
  let card: WidgetCard
  let size: CGFloat
  var body: some View {
    Text(String(card.name.trimmingCharacters(in: .whitespaces).prefix(1)).uppercased())
      .font(.system(size: size * 0.46, weight: .black))
      .foregroundStyle(Color(hex: card.fg))
      .frame(width: size, height: size)
      .background(Color(hex: card.color), in: Circle())
  }
}

/// The card's logo like the app draws it, in the card's shape: a circle or square it fills, or (rectangle) a 2:1
/// box it fills too (each crops what doesn't fit). Wordmarks (a maxRatio of 10 or more) keep their own shape. No logo: the initial.
struct LogoBadge: View {
  let card: WidgetCard
  let size: CGFloat
  var maxRatio: CGFloat = 3
  /// Inside a capsule tile: a rectangle takes the capsule's shape (its corners would poke past the tile's ends).
  var pill = false

  /// A rectangle logo's size: as large as fits boxW × size at its own proportions; inside a pill (pillW wide, size
  /// high) small enough that its corners stay within the pill's round ends.
  static func rectFit(image: UIImage, boxW: CGFloat, size: CGFloat, pillW: CGFloat?) -> CGSize {
    let r = image.size.height > 0 ? max(image.size.width / image.size.height, 0.1) : 1
    var w = min(boxW, size * r)
    var h = min(size, w / r)
    if let pillW {
      let half = size / 2
      let straight = max(0, pillW / 2 - half)
      func fits(_ k: CGFloat) -> Bool {
        let x = w * k / 2 - straight
        let y = h * k / 2
        return x <= 0 ? y <= half : x * x + y * y <= half * half
      }
      if !fits(1) {
        var lo: CGFloat = 0.3
        var hi: CGFloat = 1
        for _ in 0..<12 {
          let mid = (lo + hi) / 2
          if fits(mid) { lo = mid } else { hi = mid }
        }
        w *= lo
        h *= lo
      }
    }
    return CGSize(width: w, height: h)
  }

  var body: some View {
    if let image = Store.logo(card) {
      if card.shape == "circle" {
        Image(uiImage: image)
          .resizable()
          .scaledToFill()
          .frame(width: size, height: size)
          .clipShape(Circle())
      } else if card.shape == "rounded" {
        Image(uiImage: image)
          .resizable()
          .scaledToFill()
          .frame(width: size, height: size)
          .clipShape(RoundedRectangle(cornerRadius: size * 0.18, style: .continuous))
      } else if maxRatio < 10 {
        let w = size * min(2, max(1, maxRatio))
        let fit = Self.rectFit(image: image, boxW: w, size: size, pillW: pill ? size * max(1, maxRatio) : nil)
        Image(uiImage: image)
          .resizable()
          // The logo whole, at its own proportions, its corners lightly rounded. In a pill tile it's shrunk just
          // enough for those corners to clear the tile's round ends (rounding it into a pill cut logos off).
          .frame(width: fit.width, height: fit.height)
          .clipShape(RoundedRectangle(cornerRadius: fit.height * 0.22, style: .continuous))
          .frame(width: w, height: size)
      } else {
        // A box exactly the logo's shape, nothing behind it: white there showed round the edges as a ring.
        let ratio = CGFloat(max(card.logoRatio ?? 1, 0.1))
        let w = min(size * max(1, maxRatio), size * ratio)
        let h = w / ratio
        Image(uiImage: image)
          .resizable()
          .frame(width: w, height: h)
          .clipShape(RoundedRectangle(cornerRadius: min(w, h) * 0.24, style: .continuous))
      }
    } else {
      Initial(card: card, size: size)
    }
  }
}

/// The shown card's logo and name over its barcode, and the stamp mark at the right. A wordmark stands alone (it
/// spells the name).
struct CardHeader: View {
  let card: WidgetCard
  let fg: Color
  var height: CGFloat = L.headerHeight
  var body: some View {
    HStack(spacing: 8) {
      if card.wordmark {
        LogoBadge(card: card, size: L.headerLogo, maxRatio: 12)
      } else {
        LogoBadge(card: card, size: L.headerLogo)
        Text(card.name)
          .font(.system(size: L.headerName, weight: .black))
          .foregroundStyle(fg)
          .lineLimit(1)
      }
      Spacer(minLength: 0)
      Image("stamp")
        .resizable()
        .frame(width: L.headerStamp, height: L.headerStamp)
    }
    .padding(.horizontal, L.headerPadX)
    .frame(height: height)
  }
}

/// The barcode on white, as large as fits: linear codes span the width, 2D codes stay square. The number goes under
/// linear codes (when on), and stands alone when there's no barcode to draw. The stamp sits in the corner.
struct BarcodePanel: View {
  let card: WidgetCard
  var radius: CGFloat = L.panelRadius
  var showNumber = true
  var stamp = true

  var body: some View {
    let number = card.display ?? card.number
    Group {
      if let bars = card.bars {
        LinearCode(code: bars, number: showNumber ? number : nil)
      } else if let image = BarcodeImage.make(format: card.format, value: card.number) {
        VStack(spacing: 4) {
          Image(uiImage: image)
            .interpolation(.none)
            .resizable()
            .aspectRatio(contentMode: .fit)
          if showNumber && !card.is2D { NumberLine(text: number) }
        }
      } else {
        Text(number)
          .font(.system(size: 20, weight: .bold, design: .monospaced))
          .foregroundStyle(.black)
          .lineLimit(1)
          .minimumScaleFactor(0.5)
      }
    }
    // Never to the edge: a little white either side, more above and below.
    .padding(.horizontal, 6)
    .padding(.vertical, 10)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .overlay(alignment: .bottomTrailing) {
      if stamp {
        Image("stamp")
          .resizable()
          .frame(width: L.stampSize, height: L.stampSize)
          .padding(L.stampInset)
      }
    }
    .background(.white, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
  }
}

struct NumberLine: View {
  let text: String
  var body: some View {
    Text(text)
      .font(.system(size: 12, weight: .bold, design: .monospaced))
      .foregroundStyle(.black)
      .lineLimit(1)
      .minimumScaleFactor(0.5)
  }
}

/// A linear barcode from the app's geometry, spanning the width (stretching bars sideways keeps their ratios, so it
/// still scans): shorter rather than narrower when space is tight. The number, if any, sits right under the bars.
struct LinearCode: View {
  let code: RetailBars
  let number: String?

  var body: some View {
    GeometryReader { geo in
      let numberH: CGFloat = number == nil ? 0 : 18
      let w = geo.size.width
      let h = max(1, min(geo.size.height - numberH, code.h * w / code.w))
      VStack(spacing: 4) {
        Canvas { context, size in
          let ux = size.width / code.w
          let uy = size.height / code.h
          for bar in code.bars where bar.count == 3 {
            context.fill(Path(CGRect(x: bar[0] * ux, y: 0, width: bar[1] * ux, height: bar[2] * uy)), with: .color(.black))
          }
        }
        .frame(width: w, height: h)
        if let number { NumberLine(text: number) }
      }
      .frame(width: geo.size.width, height: geo.size.height)
    }
  }
}

/// A card in the list: its own colour with the logo centred (or its name when it has none). The shown card is
/// outlined. Tap shows its barcode.
struct CardTile: View {
  let card: WidgetCard
  let on: Bool
  let ring: Color
  var body: some View {
    Button(intent: ShowCardIntent(cardId: card.id)) {
      Group {
        if card.logo != nil {
          LogoBadge(card: card, size: L.rowHeight - L.tileInset * 2, maxRatio: 4, pill: true)
        } else {
          Text(card.name)
            .font(.system(size: 13, weight: .bold))
            .foregroundStyle(Color(hex: card.fg))
            .lineLimit(1)
            .padding(.horizontal, 8)
        }
      }
      .frame(maxWidth: .infinity)
      .frame(height: L.rowHeight)
      .background(Color(hex: card.color), in: Capsule())
      .overlay {
        if on { Capsule().strokeBorder(ring, lineWidth: 2.5) }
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
    let p = Palette(scheme, card: entry.card)
    if let card = entry.card {
      // Like the Android Card widget: on the card's colour, its logo and name over the barcode.
      VStack(spacing: 0) {
        CardHeader(card: card, fg: p.fg, height: family == .systemSmall ? 32 : 36)
        BarcodePanel(card: card, radius: 14, showNumber: WidgetPrefs.load().showNumber, stamp: false)
      }
      .padding(L.pad)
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
    let prefs = entry.prefs
    let p = Palette(scheme, card: prefs.border == "background" ? entry.shown : nil)
    if let shown = entry.shown {
      // Large: tiles under the barcode (as many as the settings allow); medium has room for the barcode only.
      let pool = prefs.limit > 0 ? Array(entry.cards.prefix(prefs.limit)) : entry.cards
      let rowCount = family == .systemLarge ? max(1, min(prefs.rows, L.maxRows)) : 0
      // Columns: auto = 3 when every logo that could be listed is square (4 when there are more cards than 3 a
      // row would show), else 2.
      let allSquare = pool.prefix(rowCount * 4).allSatisfy { $0.logo == nil || $0.roundLogo }
      let cols = prefs.columns == "auto" ? (allSquare ? (pool.count > rowCount * 3 ? 4 : 3) : 2) : max(1, min(4, Int(prefs.columns) ?? 2))
      let chips = Array(pool.prefix(cols * rowCount))
      let rows = stride(from: 0, to: chips.count, by: cols).map { Array(chips[$0 ..< min($0 + cols, chips.count)]) }
      VStack(spacing: 0) {
        top(shown, prefs: prefs, p: p, list: !rows.isEmpty)
        if !rows.isEmpty {
          VStack(spacing: L.rowGap) {
            ForEach(rows, id: \.self) { row in
              HStack(spacing: L.rowGap) {
                ForEach(row) { card in CardTile(card: card, on: card.id == shown.id, ring: p.fg) }
                // Keep a short last row's tiles the same width as the rest.
                ForEach(row.count ..< cols, id: \.self) { _ in Color.clear.frame(maxWidth: .infinity, maxHeight: 1) }
              }
            }
          }
          .padding(.horizontal, L.pad)
          .padding(.top, L.gap)
          .padding(.bottom, L.bottomPad)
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

  /// The shown card's header and barcode, by border: in the card's colour out to the widget's top edges (colour
  /// top), in a coloured frame (frame), or straight on the widget's background (whole widget, none).
  @ViewBuilder
  func top(_ shown: WidgetCard, prefs: WidgetPrefs, p: Palette, list: Bool) -> some View {
    let colour = Color(hex: shown.color)
    let onColour = Color(hex: shown.fg)
    let fw = L.frameWidth
    // Colour top: bottom corners where the list starts; without a list the widget's own corners round it.
    let outer: CGFloat = list ? L.bleedRadius : 0
    switch prefs.border {
    case "bleed", "frame":
      // ("frame" is no longer offered: widgets set up with it get the colour top.)
      Link(destination: cardURL(shown)) {
        VStack(spacing: 0) {
          CardHeader(card: shown, fg: onColour)
          // Concentric: the panel's corners run parallel to the coloured area's, a frame-width in.
          BarcodePanel(card: shown, radius: max(0, L.bleedRadius - fw), showNumber: prefs.showNumber, stamp: false)
        }
        // No colour above the header: it has room of its own.
        .padding(.horizontal, fw)
        .padding(.bottom, fw)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(colour)
        .clipShape(UnevenRoundedRectangle(bottomLeadingRadius: outer, bottomTrailingRadius: outer, style: .continuous))
      }
    default:
      // Whole widget (on the card's colour) or none (on the widget's background).
      Link(destination: cardURL(shown)) {
        VStack(spacing: 0) {
          CardHeader(card: shown, fg: p.fg)
          BarcodePanel(card: shown, radius: L.panelRadius, showNumber: prefs.showNumber, stamp: false)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
      .padding(.horizontal, L.pad)
      .padding(.bottom, list ? 0 : L.pad)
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
    .contentMarginsDisabled()
  }
}

struct FavouritesWidget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: "Favourites", intent: WalletIntent.self, provider: ListProvider()) { entry in
      ListWidgetView(entry: entry)
    }
    .configurationDisplayName("Cards")
    .description("Your cards, favourites first: tap one to show its barcode.")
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
