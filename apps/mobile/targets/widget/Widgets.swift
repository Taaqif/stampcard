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
}

struct ListProvider: TimelineProvider {
  func placeholder(in context: Context) -> ListEntry { ListEntry(date: .now, cards: []) }
  func getSnapshot(in context: Context, completion: @escaping (ListEntry) -> Void) {
    completion(ListEntry(date: .now, cards: Store.cards()))
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<ListEntry>) -> Void) {
    completion(Timeline(entries: [ListEntry(date: .now, cards: Store.cards())], policy: .never))
  }
}

func cardURL(_ card: WidgetCard) -> URL { URL(string: "stampcard://card/\(card.id)")! }

// MARK: - Views

struct CardWidgetView: View {
  let entry: CardEntry
  @Environment(\.widgetFamily) var family

  var body: some View {
    if let card = entry.card {
      let fg = Color(hex: card.fg)
      VStack(alignment: .leading, spacing: 8) {
        Text(card.name)
          .font(.system(size: 17, weight: .black))
          .tracking(-0.6)
          .foregroundStyle(fg)
          .lineLimit(1)
        if family != .systemSmall, let image = BarcodeImage.make(format: card.format, value: card.number) {
          Image(uiImage: image)
            .interpolation(.none)
            .resizable()
            .aspectRatio(contentMode: .fit)
            .padding(10)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(.white, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        } else {
          Spacer(minLength: 0)
          Text(card.number)
            .font(.system(size: 15, weight: .bold, design: .monospaced))
            .foregroundStyle(fg)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
        }
      }
      .containerBackground(for: .widget) { Color(hex: card.color) }
      .widgetURL(cardURL(card))
    } else {
      VStack(spacing: 6) {
        Text("No cards yet").font(.system(size: 15, weight: .bold))
        Text("Add one in Stamp Card").font(.system(size: 12)).foregroundStyle(.secondary)
      }
      .containerBackground(for: .widget) { Color("$widgetBackground") }
    }
  }
}

struct ListWidgetView: View {
  let entry: ListEntry
  @Environment(\.widgetFamily) var family

  var body: some View {
    let favourites = entry.cards.filter { $0.favorite == 1 }
    let shown = Array((favourites.isEmpty ? entry.cards : favourites).prefix(family == .systemLarge ? 6 : 2))
    VStack(alignment: .leading, spacing: 6) {
      Text(favourites.isEmpty ? "Stamp Card" : "Favourites")
        .font(.system(size: 15, weight: .black))
        .tracking(-0.4)
      if shown.isEmpty {
        Spacer()
        Text("No cards yet").font(.system(size: 13, weight: .semibold)).foregroundStyle(.secondary)
        Spacer()
      }
      ForEach(shown) { card in
        Link(destination: cardURL(card)) {
          HStack {
            Text(card.name)
              .font(.system(size: 15, weight: .heavy))
              .foregroundStyle(Color(hex: card.fg))
              .lineLimit(1)
            Spacer(minLength: 0)
          }
          .padding(.horizontal, 12)
          .frame(maxWidth: .infinity, minHeight: 40, maxHeight: 48)
          .background(Color(hex: card.color), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
      }
      Spacer(minLength: 0)
    }
    .containerBackground(for: .widget) { Color("$widgetBackground") }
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
    .configurationDisplayName("Favourites")
    .description("Your favourite cards, one tap away.")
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
