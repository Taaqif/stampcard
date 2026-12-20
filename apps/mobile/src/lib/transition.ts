import { type ComponentRef, useSyncExternalStore } from "react";
import type { View } from "react-native";

export type ViewRef = ComponentRef<typeof View>;

export type Rect = { x: number; y: number; width: number; height: number };
export type Corners = { tl: number; tr: number; bl: number; br: number };

/**
 * Where an opened card came from, so the card screen can grow out of the tile (the web's shared-element view
 * transition): the coloured box expands to the full screen, and the logo and name glide to their new places.
 */
export type Origin = {
  id: string;
  box: Rect;
  /** The tile's corner radii (list rows only round the first/last row's outer corners). */
  radius: Corners;
  logo: Rect | null;
  name: Rect | null;
  nameSize: number;
  /** How the tile sets its name, so the card screen can draw the tile's version while it morphs (same line breaks). */
  nameLines: number;
  nameAlign: "left" | "center";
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
    // A view that's detached (its screen going away) may never answer: give up rather than wait forever, which
    // left an opening or closing card stuck part way, on top of everything.
    const timer = setTimeout(() => resolve(null), 300);
    node.measureInWindow((x, y, width, height) => {
      clearTimeout(timer);
      resolve(width ? { x, y, width, height } : null);
    });
  });
}

/**
 * Rects measured while the tile is still springing back from its press scale (`scale` < 1 around the tile's
 * centre): map them back to where they are at rest, so the card grows from exactly where the tile settles.
 */
export function unscale(r: Rect | null, about: Rect, scale: number): Rect | null {
  if (!r || scale === 1 || scale <= 0) return r;
  const cx = about.x + about.width / 2;
  const cy = about.y + about.height / 2;
  return { x: cx + (r.x - cx) / scale, y: cy + (r.y - cy) / scale, width: r.width / scale, height: r.height / scale };
}

/** The card currently open over the wallet: its tile hides, so only the growing copy is seen (no double edges). */
let openId: string | null = null;
const listeners = new Set<() => void>();
export function setOpenCard(id: string | null) {
  openId = id;
  for (const l of listeners) l();
}
export const useOpenCard = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => openId,
  );

/**
 * Each card's tile, as it is now: tiles register how to measure themselves, so a closing card can shrink back to
 * where its tile is *now* (it may have moved while the card was open: favourited, re-sorted, synced).
 */
const tiles = new Map<string, () => Promise<Origin | null>>();
export function registerTile(id: string, measureTile: () => Promise<Origin | null>) {
  tiles.set(id, measureTile);
  return () => {
    if (tiles.get(id) === measureTile) tiles.delete(id);
  };
}
/** Where this card's tile is now (null: not in the list any more). */
export const remeasureTile = (id: string) =>
  Promise.race([
    tiles.get(id)?.() ?? Promise.resolve(null),
    // Never left waiting: closing goes ahead (sliding away) if the tile doesn't answer in time.
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 300)),
  ]);
