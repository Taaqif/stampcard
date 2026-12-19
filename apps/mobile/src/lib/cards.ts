import { type Card, type CardField, type CardInput, type CardPatch, LOGO_SHAPES, type LogoShape, TEXT_COLORS, type TextColor } from "@stampcard/shared";
import { randomUUID } from "expo-crypto";
import type { SQLiteBindValue } from "expo-sqlite";
import { Directory, File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";
import { sniff } from "./logo-lookup";
import { db, migrate } from "./db";
import { getSettings } from "./settings";

/** A card as the app sees it: the shared Card shape plus where its logo lives on this phone. */
export type LocalCard = Card & { logoUri: string | null };

type Row = {
  id: string;
  owner_id: string | null;
  owner_name: string;
  is_owner: number;
  access: string | null;
  households: string;
  category: string | null;
  name: string;
  number: string;
  barcode_format: string | null;
  color: string;
  notes: string;
  website: string;
  expires_on: string | null;
  fields: string;
  logo_shape: string;
  logo_colors: string;
  text_color: string;
  favorite: number;
  archived: number;
  shared_with_household: number;
  logo_uri: string | null;
  logo_version: string | null;
  has_logo: number;
  last_used_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  dirty: number;
  fav_dirty: number;
  logo_dirty: number;
};

export type CardRow = Row;

/** The stored logo colours (a JSON array), or none. */
export function parseColors(json: string | null | undefined): string[] {
  try {
    const v = JSON.parse(json ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((c): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 8) : [];
  } catch {
    return [];
  }
}

function parseHouseholds(json: string | null | undefined): { id: string; name: string }[] {
  try {
    const v = JSON.parse(json ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((h): h is { id: string; name: string } => !!h && typeof h.id === "string" && typeof h.name === "string") : [];
  } catch {
    return [];
  }
}

/** The owner, or someone it's shared with as a contributor: may change the card (only the owner deletes or shares). */
export const canEditCard = (card: Pick<LocalCard, "isOwner" | "access">) => card.isOwner || card.access === "contributor";

function parseFields(json: string): CardField[] {
  try {
    const v = JSON.parse(json) as unknown;
    return Array.isArray(v) ? (v as CardField[]) : [];
  } catch {
    return [];
  }
}

export function toCard(r: Row): LocalCard {
  return {
    id: r.id,
    ownerId: r.owner_id ?? "local",
    ownerName: r.owner_name,
    isOwner: r.is_owner === 1,
    name: r.name,
    number: r.number,
    barcodeFormat: r.barcode_format as Card["barcodeFormat"],
    color: r.color,
    notes: r.notes,
    website: r.website,
    expiresOn: r.expires_on,
    fields: parseFields(r.fields),
    logoShape: (LOGO_SHAPES as readonly string[]).includes(r.logo_shape) ? (r.logo_shape as LogoShape) : "auto",
    logoColors: parseColors(r.logo_colors),
    textColor: (TEXT_COLORS as readonly string[]).includes(r.text_color) ? (r.text_color as TextColor) : "auto",
    favorite: r.favorite === 1,
    archived: r.archived === 1,
    category: r.category || null,
    sharedWithHousehold: r.shared_with_household === 1,
    access: r.is_owner === 1 ? "owner" : r.access === "contributor" ? "contributor" : "viewer",
    households: parseHouseholds(r.households),
    hasLogo: !!r.logo_uri,
    lastUsedAt: r.last_used_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    logoUri: r.logo_uri,
  };
}

// ---------- in-memory snapshot, kept in step with SQLite ----------

let snapshot: LocalCard[] | null = null;
const listeners = new Set<() => void>();
const changeHooks = new Set<(reason: "local" | "sync") => void>();

export function getCards(): LocalCard[] {
  if (!snapshot) {
    migrate();
    snapshot = db.getAllSync<Row>("SELECT * FROM cards WHERE deleted_at IS NULL").map(toCard);
  }
  return snapshot;
}

export function getCard(id: string): LocalCard | undefined {
  return getCards().find((c) => c.id === id);
}

/** Drop the in-memory copy so the next read comes from SQLite (widgets: another process may have written). */
export function invalidateCards() {
  snapshot = null;
}

/** Reload from SQLite and tell the UI. `local` = the user changed something (sync it, refresh widgets). */
export function notifyCardsChanged(reason: "local" | "sync") {
  snapshot = null;
  listeners.forEach((l) => l());
  changeHooks.forEach((h) => h(reason));
}

/** Side effects of card changes (sync, widgets). Registered once at start-up. */
export function onCardsChanged(fn: (reason: "local" | "sync") => void) {
  changeHooks.add(fn);
  return () => changeHooks.delete(fn);
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function useCards(): LocalCard[] {
  return useSyncExternalStore(subscribe, getCards, getCards);
}

export function useCard(id: string | undefined): LocalCard | undefined {
  const cards = useCards();
  return id ? cards.find((c) => c.id === id) : undefined;
}

// ---------- writes (all local; sync picks up rows marked dirty) ----------

const now = () => new Date().toISOString();

function owner() {
  const s = getSettings();
  return s.server
    ? { id: s.server.user.id, name: s.server.user.name }
    : { id: "local", name: s.name || "You" };
}

export function createCard(input: Omit<CardInput, "archived"> & { archived?: boolean; id?: string }): string {
  migrate();
  const id = input.id ?? randomUUID();
  const t = now();
  const o = owner();
  db.runSync(
    `INSERT INTO cards (id, owner_id, owner_name, is_owner, name, number, barcode_format, color, notes, website,
       expires_on, fields, logo_shape, logo_colors, text_color, favorite, archived, shared_with_household, created_at,
       updated_at, category, dirty, fav_dirty)
     VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`,
    [
      id,
      o.id,
      o.name,
      input.name,
      input.number,
      input.barcodeFormat,
      input.color,
      input.notes ?? "",
      input.website ?? "",
      input.expiresOn ?? null,
      JSON.stringify(input.fields ?? []),
      input.logoShape ?? "auto",
      JSON.stringify(input.logoColors ?? []),
      input.textColor ?? "auto",
      input.favorite ? 1 : 0,
      input.archived ? 1 : 0,
      input.sharedWithHousehold ? 1 : 0,
      t,
      t,
      input.category || null,
    ],
  );
  notifyCardsChanged("local");
  return id;
}

const COLUMNS: Record<Exclude<keyof CardPatch, "favorite" | "archived" | "category">, string> = {
  name: "name",
  number: "number",
  barcodeFormat: "barcode_format",
  color: "color",
  notes: "notes",
  website: "website",
  expiresOn: "expires_on",
  fields: "fields",
  logoShape: "logo_shape",
  logoColors: "logo_colors",
  textColor: "text_color",
  sharedWithHousehold: "shared_with_household",
};

export function updateCard(id: string, patch: CardPatch) {
  const { favorite, archived, category, ...rest } = patch;
  const sets: string[] = [];
  const values: SQLiteBindValue[] = [];
  for (const [k, v] of Object.entries(rest) as [keyof typeof COLUMNS, unknown][]) {
    if (v === undefined) continue;
    sets.push(`${COLUMNS[k]} = ?`);
    values.push(k === "fields" || k === "logoColors" ? JSON.stringify(v) : typeof v === "boolean" ? (v ? 1 : 0) : (v as string | null));
  }
  if (sets.length) {
    sets.push("updated_at = ?", "dirty = 1");
    values.push(now());
  }
  if (favorite !== undefined) sets.push(`favorite = ${favorite ? 1 : 0}`, "fav_dirty = 1");
  if (archived !== undefined) sets.push(`archived = ${archived ? 1 : 0}`, "fav_dirty = 1");
  if (category !== undefined) {
    sets.push("category = ?", "fav_dirty = 1");
    values.push(category || null);
  }
  if (!sets.length) return;
  db.runSync(`UPDATE cards SET ${sets.join(", ")} WHERE id = ?`, [...values, id]);
  notifyCardsChanged("local");
}

export const toggleFavorite = (card: LocalCard) => updateCard(card.id, { favorite: !card.favorite });
/** Put a card away (out of the wallet and widgets) or bring it back. */
export const setArchived = (id: string, archived: boolean) => updateCard(id, { archived });

export function deleteCard(id: string) {
  const row = db.getFirstSync<Pick<Row, "logo_uri">>("SELECT logo_uri FROM cards WHERE id = ?", [id]);
  deleteLogoFile(row?.logo_uri);
  if (getSettings().server) {
    // Tombstone: the server needs to hear about it. Removed once the sync goes through.
    db.runSync(
      "UPDATE cards SET deleted_at = ?, updated_at = ?, dirty = 1, logo_uri = NULL, logo_dirty = 0 WHERE id = ?",
      [now(), now(), id],
    );
  } else {
    db.runSync("DELETE FROM cards WHERE id = ?", [id]);
  }
  db.runSync("DELETE FROM widget_cards WHERE card_id = ?", [id]);
  notifyCardsChanged("local");
}

/** Opening a card counts as using it ("Recently used" sort). Local only; doesn't need syncing. */
export function markUsed(id: string) {
  db.runSync("UPDATE cards SET last_used_at = ? WHERE id = ?", [now(), id]);
  // No notify: re-sorting the wallet under the user's finger is exactly what we don't want (same as the web).
  // The in-memory snapshot keeps the old time; the next app start sorts with the new one.
}

// ---------- logos (files in the app's document directory) ----------

export const logoDir = () => {
  const d = new Directory(Paths.document, "logos");
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
};

/**
 * A logo file no card uses any more. Not deleted now: a screen that's open (the card, its edit form) may still be
 * showing it, and saving that form copies it, so deleting it under them blanked the logo and lost it on save.
 * sweepLogoFiles() clears unused files on the next app start.
 */
export function deleteLogoFile(_uri: string | null | undefined) {}

/** App start: delete logo files no card refers to (replaced or removed logos, from deleteLogoFile). */
export function sweepLogoFiles() {
  try {
    const dir = logoDir();
    // By file name (not the whole URI, whose spelling could differ and would then sweep every logo away).
    const name = (uri: string) => decodeURIComponent(uri.slice(uri.lastIndexOf("/") + 1));
    const used = new Set(
      db
        .getAllSync<{ logo_uri: string }>("SELECT logo_uri FROM cards WHERE logo_uri IS NOT NULL")
        .map((r) => name(r.logo_uri)),
    );
    for (const f of dir.list()) {
      // Not one written in the last few minutes: a sync (here or in the widgets' runtime) may be about to point a card at it.
      if (f instanceof File && !used.has(name(f.uri)) && Date.now() - (f.info().modificationTime ?? 0) > 10 * 60_000) {
        try {
          f.delete();
        } catch {
          /* next time */
        }
      }
    }
  } catch {
    /* next start */
  }
}

/** Store a picked image as the card's logo (or remove it with null). Uploaded on the next sync. */
export function setLogo(id: string, source: { uri: string } | null) {
  const row = db.getFirstSync<Pick<Row, "logo_uri">>("SELECT logo_uri FROM cards WHERE id = ?", [id]);
  let uri: string | null = null;
  if (source) {
    const src = new File(source.uri);
    // The picked file is gone (a cache the OS cleared): keep the card's logo rather than fail half way through.
    if (!src.exists) return;
    // The extension from the bytes, not the name: a picked photo or a cached download may have none, or the wrong one.
    const ext = sniff(src.bytesSync()) ?? "png";
    // New name per version so <Image> caches never show the old logo.
    const dest = new File(logoDir(), `${id}-${Date.now()}.${ext}`);
    src.copy(dest);
    uri = dest.uri;
  }
  deleteLogoFile(row?.logo_uri);
  db.runSync("UPDATE cards SET logo_uri = ?, logo_dirty = ?, updated_at = ?, dirty = 1 WHERE id = ?", [
    uri,
    uri ? 1 : 2,
    now(),
    id,
  ]);
  notifyCardsChanged("local");
}
