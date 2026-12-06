import type { WidgetInfo, WidgetTaskHandlerProps } from "react-native-android-widget";
import { invalidateCards } from "@/lib/cards";
import { forgetWidget, widgetCard, widgetCards } from "../data";
import { CardWidget, FavouritesWidget } from "./widgets";

export function renderAndroidWidget(info: WidgetInfo) {
  if (info.widgetName === "Card") return <CardWidget card={widgetCard(info.widgetId)} width={info.width} height={info.height} />;
  const { cards, favourites } = widgetCards();
  return {
    light: <FavouritesWidget cards={cards} favourites={favourites} dark={false} />,
    dark: <FavouritesWidget cards={cards} favourites={favourites} dark />,
  };
}

/** Runs headless (app closed): the home screen asks for a widget to be drawn, resized or removed. */
export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  switch (props.widgetAction) {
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
