import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { getCards } from "@/lib/cards";
import { kvSet } from "@/lib/db";
import { readWidgetThumbs, type WidgetThumbs, WIDGET_THUMBS_KEY } from "./data";

/** Widget tiles are about 40 dp and header logos smaller; wide wordmarks get a longer side. */
const SHORT = 144;
const LONG = 576;

let running: Promise<void> | null = null;

/**
 * Small copies of the card logos for the home-screen widgets, made by the app ahead of time. A widget tap with the
 * app closed starts from nothing: reading these (a few KB each, size already known) instead of every full logo
 * keeps that redraw quick. Logos without one yet fall back to the full file, so nothing breaks while they're made.
 */
export function prepareWidgetThumbs(): Promise<void> {
  running ??= make().finally(() => {
    running = null;
  });
  return running;
}

async function make() {
  const dir = new Directory(Paths.document, "widget-logos");
  if (!dir.exists) dir.create({ intermediates: true });
  const thumbs: WidgetThumbs = readWidgetThumbs();
  const wanted = new Set<string>();
  let changed = false;
  for (const card of getCards()) {
    const src = card.logoUri;
    if (!src || card.archived) continue;
    wanted.add(src);
    if (thumbs[src] && new File(thumbs[src].uri).exists) continue;
    try {
      const img = await ImageManipulator.manipulate(src).renderAsync();
      const { width: w, height: h } = img;
      if (!w || !h) continue;
      const scale = Math.min(1, SHORT / Math.min(w, h), LONG / Math.max(w, h));
      const small =
        scale < 1
          ? await ImageManipulator.manipulate(src)
              .resize({ width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) })
              .renderAsync()
          : img;
      const saved = await small.saveAsync({ format: SaveFormat.PNG });
      // Named after the logo file: logo files get a new name whenever a logo changes, so this never goes stale.
      const name = `${src.split("/").pop()?.replace(/\.[a-z0-9]+$/i, "") ?? "logo"}.png`;
      const dest = new File(dir, name);
      if (dest.exists) dest.delete();
      new File(saved.uri).move(dest);
      thumbs[src] = { uri: dest.uri, ratio: w / h };
      changed = true;
    } catch {
      /* the widget falls back to the full logo */
    }
  }
  // Drop copies of logos that are gone (changed, removed, card deleted).
  for (const [src, t] of Object.entries(thumbs)) {
    if (wanted.has(src)) continue;
    try {
      const f = new File(t.uri);
      if (f.exists) f.delete();
    } catch {
      /* ignore */
    }
    delete thumbs[src];
    changed = true;
  }
  if (changed) kvSet(WIDGET_THUMBS_KEY, JSON.stringify(thumbs));
}
