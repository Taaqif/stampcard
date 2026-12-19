import { type RefObject, useEffect, useRef } from "react";

/** How far (px) the card has to be pulled, or how fast (px/ms) flicked, to close on release. */
const CLOSE_AT = 110;
const FLICK = 0.6;
/** The pull never goes past this (about a third of a phone screen), however far the finger goes. */
const PULL_MAX = 260;

/** Rubber band: easy at first, harder the further it goes, never past PULL_MAX. */
const rubber = (d: number) => PULL_MAX * (1 - Math.exp(-d / PULL_MAX));

/**
 * Swipe down to close, like the app's card screen: with the page scrolled to the top, a downward drag pulls the
 * card down (rounded, a touch smaller), and letting go far or fast enough closes it; otherwise it springs back.
 * Touch only (a mouse drag selects text as usual). `onClose` runs with the card still where it was pulled, so the
 * view transition back to the wallet starts from there.
 */
export function useSwipeToClose(ref: RefObject<HTMLElement | null>, onClose: () => void, enabled = true) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let start: { y: number; x: number; t: number } | null = null;
    let pulling = false;
    let last = { y: 0, t: 0 };
    let velocity = 0;
    let done = false;

    const set = (d: number, animate: boolean) => {
      const k = d / PULL_MAX;
      el.style.transition = animate ? "transform 260ms cubic-bezier(0.2, 0.8, 0.2, 1), border-radius 260ms" : "none";
      el.style.transform = d ? `translateY(${d}px) scale(${1 - 0.06 * k})` : "";
      el.style.borderRadius = d ? `${Math.round(12 + 28 * k)}px` : "";
      el.style.overflow = d ? "hidden" : "";
    };

    const onStart = (e: TouchEvent) => {
      if (done || e.touches.length !== 1) return;
      const t = e.touches[0]!;
      start = window.scrollY <= 0 ? { y: t.clientY, x: t.clientX, t: e.timeStamp } : null;
      pulling = false;
      velocity = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (!start || done) return;
      const t = e.touches[0]!;
      const dy = t.clientY - start.y;
      const dx = t.clientX - start.x;
      if (!pulling) {
        // Only a clearly downward drag from the top: sideways (back swipe) or upward (scroll) is left alone.
        if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
        if (dy <= 0 || Math.abs(dx) > dy || window.scrollY > 0) {
          start = null;
          return;
        }
        pulling = true;
        last = { y: t.clientY, t: e.timeStamp };
      }
      // Ours now: no page scroll or pull-to-refresh under it.
      e.preventDefault();
      const dt = e.timeStamp - last.t;
      if (dt > 0) velocity = (t.clientY - last.y) / dt;
      last = { y: t.clientY, t: e.timeStamp };
      set(rubber(Math.max(0, dy)), false);
    };
    const onEnd = (e: TouchEvent) => {
      if (!start || !pulling || done) {
        start = null;
        return;
      }
      const dy = (e.changedTouches[0]?.clientY ?? last.y) - start.y;
      start = null;
      pulling = false;
      if (rubber(Math.max(0, dy)) >= CLOSE_AT || (velocity > FLICK && dy > 30)) {
        done = true;
        navigator.vibrate?.(10);
        close.current();
        return;
      }
      set(0, true);
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
      set(0, false);
    };
  }, [ref, enabled]);
}
