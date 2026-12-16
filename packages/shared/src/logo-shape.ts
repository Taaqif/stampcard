/**
 * How a card's logo is framed: chosen per card, or "auto" for the best guess from the logo's own shape.
 * - circle: cropped to a circle (round marks, app icons)
 * - rounded: cropped to a rounded square
 * - rect: the whole logo in its own proportions, softly rounded (wordmarks, wide or tall logos)
 */
export const LOGO_SHAPES = ["auto", "circle", "rounded", "rect"] as const;
export type LogoShape = (typeof LOGO_SHAPES)[number];
export type ResolvedLogoShape = Exclude<LogoShape, "auto">;

export const LOGO_SHAPE_LABELS: Record<ResolvedLogoShape, string> = {
  circle: "Circle",
  rounded: "Rounded",
  rect: "Rectangle",
};

/** The best guess for a logo of this width ÷ height: square-ish ones in a circle, anything else as it is. */
export const guessLogoShape = (ratio: number | null | undefined): ResolvedLogoShape =>
  ratio == null || (ratio > 0.85 && ratio < 1.2) ? "circle" : "rect";

/** The shape to draw: the card's choice, or the guess. */
export const resolveLogoShape = (shape: LogoShape | null | undefined, ratio: number | null | undefined): ResolvedLogoShape =>
  shape && shape !== "auto" ? shape : guessLogoShape(ratio);
