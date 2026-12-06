import type { ComponentRef } from "react";
import type { View } from "react-native";

export type ViewRef = ComponentRef<typeof View>;

export type Rect = { x: number; y: number; width: number; height: number };

/**
 * Where an opened card came from, so the card screen can grow out of the tile (the web's shared-element view
 * transition): the coloured box expands to the full screen, and the logo and name glide to their new places.
 */
export type Origin = {
  id: string;
  box: Rect;
  radius: number;
  logo: Rect | null;
  name: Rect | null;
  nameSize: number;
};

let origin: Origin | null = null;

export const setOrigin = (o: Origin | null) => {
  origin = o;
};

/** The origin for this card, if the user just tapped its tile (deep links / widgets have none). */
export const peekOrigin = (id: string) => (origin?.id === id ? origin : null);

export function measure(ref: React.RefObject<ViewRef | null>): Promise<Rect | null> {
  return new Promise((resolve) => {
    const node = ref.current;
    if (!node) return resolve(null);
    node.measureInWindow((x, y, width, height) => resolve(width ? { x, y, width, height } : null));
  });
}
