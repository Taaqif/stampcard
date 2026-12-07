/** The app's real widget module (apps/mobile/src/widgets/android/widgets.tsx), loaded by /widget-lab in dev. */
declare module "virtual:mobile-widgets" {
  import type { ReactElement } from "react";
  export type SampleCard = {
    id: string;
    name: string;
    number: string;
    barcodeFormat: string | null;
    color: string;
    logoUri: string | null;
    favorite: boolean;
  };
  export type WidgetStyle = Record<string, string | number | boolean>;
  export const WIDGET_STYLE: WidgetStyle;
  export const SELECT: string;
  type Common = { width: number; height: number; dark: boolean; style?: Partial<WidgetStyle> };
  export function CardWidget(p: Common & { card: SampleCard | null }): ReactElement;
  export function FavouritesWidget(p: Common & { shown: SampleCard | null; cards: SampleCard[] }): ReactElement;
}
