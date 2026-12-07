import type { WidgetInfo, WidgetTaskHandlerProps } from "react-native-android-widget";
import { invalidateCards } from "@/lib/cards";
import { forgetWidget, setWidgetCard, widgetCard, widgetCards } from "../data";
import { CardWidget, FavouritesWidget, SELECT } from "./widgets";

export function renderAndroidWidget(info: WidgetInfo) {
  const { width, height, widgetId } = info;
  if (info.widgetName === "Card") {
    const card = widgetCard(widgetId);
    return {
      light: <CardWidget card={card} width={width} height={height} dark={false} />,
      dark: <CardWidget card={card} width={width} height={height} dark />,
    };
  }
  // Favourites: the card last tapped in this widget, else the first one.
  const { cards } = widgetCards();
  const picked = widgetCard(widgetId);
  const shown = (picked && cards.find((c) => c.id === picked.id)) ?? cards[0] ?? null;
  return {
    light: <FavouritesWidget shown={shown} cards={cards} width={width} height={height} dark={false} />,
    dark: <FavouritesWidget shown={shown} cards={cards} width={width} height={height} dark />,
  };
}

/** Runs headless (app closed): the home screen asks for a widget to be drawn, resized, tapped or removed. */
export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  switch (props.widgetAction) {
    case "WIDGET_CLICK":
      if (props.clickAction === SELECT && typeof props.clickActionData?.id === "string") {
        setWidgetCard(props.widgetInfo.widgetId, props.clickActionData.id);
      }
      invalidateCards();
      props.renderWidget(renderAndroidWidget(props.widgetInfo));
      break;
    case "WIDGET_ADDED":
    case "WIDGET_UPDATE":
    case "WIDGET_RESIZED":
      // Always read fresh data: the app may have changed it since this JS context last ran.
      invalidateCards();
      props.renderWidget(renderAndroidWidget(props.widgetInfo));
      break;
    case "WIDGET_DELETED":
      forgetWidget(props.widgetInfo.widgetId);
      break;
    default:
      break;
  }
}
