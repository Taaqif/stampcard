/**
 * How a card's logo is framed: chosen per card, or "auto" for the best guess from the logo's own shape.
 * - circle: cropped to a circle (round marks, app icons)
 * - rounded ("Square"): cropped to a square with softly rounded corners
 * - rect ("Rectangle"): a 2:1 box (RECT_RATIO), the whole logo fitted inside on a white plate (wordmarks, wide logos)
 * The stored values stay as they were ("rounded", "rect"); only how they look and are named changed.
 */
export const LOGO_SHAPES = ["auto", "circle", "rounded", "rect"] as const;
export type LogoShape = (typeof LOGO_SHAPES)[number];
export type ResolvedLogoShape = Exclude<LogoShape, "auto">;

export const LOGO_SHAPE_LABELS: Record<ResolvedLogoShape, string> = {
  circle: "Circle",
  rounded: "Square",
  rect: "Rectangle",
};

/** The rectangle shape's width ÷ height. */
export const RECT_RATIO = 2;
/** Corner radius of the square, and of the rectangle, as a share of the shape's height. */
export const SQUARE_RADIUS = 0.18;
export const RECT_RADIUS = 0.22;

/** The best guess for a logo of this width ÷ height: square-ish in a circle, wide in a rectangle, tall in a square. */
export const guessLogoShape = (ratio: number | null | undefined): ResolvedLogoShape =>
  ratio == null || (ratio > 0.85 && ratio < 1.2) ? "circle" : ratio >= 1.2 ? "rect" : "rounded";

/** The shape to draw: the card's choice, or the guess. */
export const resolveLogoShape = (shape: LogoShape | null | undefined, ratio: number | null | undefined): ResolvedLogoShape =>
  shape && shape !== "auto" ? shape : guessLogoShape(ratio);
