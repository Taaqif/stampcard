import { type CSSProperties, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

const none: CSSProperties = {};

/**
 * Shared-element names for the wallet tile ⇄ open card transition (View Transitions API).
 * The same name on both pages makes the browser morph one element into the other.
 */
export const cardTransition = (id: string) => ({
  // Class lets index.css style every card surface group without knowing ids.
  surface: { viewTransitionName: `card-${id}`, viewTransitionClass: "card" } as CSSProperties,
  logo: { viewTransitionName: `card-logo-${id}`, viewTransitionClass: "card-part" } as CSSProperties,
  name: { viewTransitionName: `card-name-${id}`, viewTransitionClass: "card-part" } as CSSProperties,
});

/*
 * Only the card being opened / returned to carries names. If every wallet tile were named, each would be
 * its own transition layer, and tiles later in the stacking order would draw over the morphing card.
 */
let activeCard: string | null = null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));

export function setActiveCard(id: string) {
  if (activeCard === id) return;
  activeCard = id;
  listeners.forEach((fn) => fn());
}

const unnamed = { surface: none, logo: none, name: none };

/** Transition styles for a wallet tile: named only while it's the active card. */
export function useTileTransition(id: string) {
  const active = useSyncExternalStore(subscribe, () => activeCard);
  return active === id ? cardTransition(id) : unnamed;
}

/** Tile click: name this tile synchronously so the "before" snapshot (taken right after) includes it. */
export function startCardTransition(id: string, color: string, tile: Element) {
  flushSync(() => setActiveCard(id));
  primeCardTransition(color, tile);
}

/**
 * Open-card bits with no wallet counterpart (back/star/edit row, "Shared by" line) get their own layers so
 * they fade up into place instead of being uncovered as the card box grows.
 */
const fade = (name: string): CSSProperties =>
  ({ viewTransitionName: name, viewTransitionClass: "card-fade" }) as CSSProperties;
export const cardViewFades = {
  controls: fade("card-controls"),
  meta: fade("card-meta"),
};

/** The white barcode panel on the open card slides up on its own. */
export const panelTransition: CSSProperties = { viewTransitionName: "card-panel" };

/**
 * The morphing box is drawn by a ::view-transition-group pseudo-element, which can't read the card's
 * inline styles, so hand it the card's colour and the tile's corner radius through CSS variables.
 * Call on tile click (colour + radius) and when the open card mounts (colour, for the way back).
 */
export function primeCardTransition(color: string, from?: Element) {
  const root = document.documentElement.style;
  root.setProperty("--vt-card", color);
  if (from) root.setProperty("--vt-radius", getComputedStyle(from).borderTopLeftRadius || "0px");
}
