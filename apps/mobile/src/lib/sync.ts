import type { Card, ServerInfo, SyncChange, SyncResponse, User, UserPreferences } from "@stampcard/shared";
import { Directory, File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import { useSyncExternalStore } from "react";
import { ApiError, api, getToken, normalizeServerUrl, setToken } from "./api";
import { type CardRow, deleteLogoFile, logoDir, notifyCardsChanged, parseColors } from "./cards";
import { db, kvGet, kvSet, migrate } from "./db";
import { shrinkLogo, sniff } from "./logo-lookup";
import { can, getSettings, updateServer, updateSettings } from "./settings";

/**
 * Optional server sync. The phone is always the source the UI reads; this pushes local changes and merges the
 * server's (contract: apps/mobile/README.md). Failures never lose data: rows stay dirty and go next time.
 */

export type SyncState = { running: boolean; lastError: string | null; lastSyncedAt: string | null; offline: boolean };
let state: SyncState = { running: false, lastError: null, lastSyncedAt: null, offline: false };
const listeners = new Set<() => void>();
const setState = (patch: Partial<SyncState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
export const useSyncState = () =>
  useSyncExternalStore(
    (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    () => state,
    () => state,
  );

const OWNER_FIELDS = [
  ["name", "name"],
  ["number", "number"],
  ["barcodeFormat", "barcode_format"],
  ["color", "color"],
  ["notes", "notes"],
  ["website", "website"],
  ["expiresOn", "expires_on"],
  ["logoShape", "logo_shape"],
  ["textColor", "text_color"],
] as const;

function toChange(r: CardRow): SyncChange {
  const base = { id: r.id, updatedAt: r.updated_at, deleted: false } as SyncChange;
  if (r.deleted_at) return { ...base, updatedAt: r.deleted_at, deleted: true };
  const change: SyncChange = { ...base };
  if (r.fav_dirty) {
    change.favorite = r.favorite === 1;
    if (can("archive")) change.archived = r.archived === 1;
    if (can("categories")) change.category = r.category || null;
  }
  // The owner's changes, and a contributor's (the server checks): everything but who it's shared with.
  if (r.dirty && (r.is_owner || r.access === "contributor")) {
    for (const [k, col] of OWNER_FIELDS) (change as Record<string, unknown>)[k] = r[col];
    change.fields = JSON.parse(r.fields);
    change.logoColors = parseColors(r.logo_colors);
    if (r.is_owner) change.sharedWithHousehold = r.shared_with_household === 1;
  }
  return change;
}

let pending: Promise<void> | null = null;
let again = false;

/** Run a sync now (coalesces: a request during a sync runs one more pass afterwards). */
export function syncNow(): Promise<void> {
  if (!getSettings().server || getSettings().server?.needsReconnect) return Promise.resolve();
  if (pending) {
    again = true;
    return pending;
  }
  pending = (async () => {
    setState({ running: true });
    try {
      do {
        again = false;
        await syncOnce();
      } while (again);
      setState({ lastError: null, offline: false, lastSyncedAt: new Date().toISOString() });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        updateServer({ needsReconnect: true });
        setState({ lastError: "Signed out by the server. Reconnect to keep syncing." });
      } else if (e instanceof ApiError && e.status === 0) setState({ offline: true, lastError: null });
      else setState({ lastError: e instanceof Error ? e.message : "Sync failed" });
    } finally {
      setState({ running: false });
      pending = null;
    }
  })();
  return pending;
}

let timer: ReturnType<typeof setTimeout> | null = null;
/** Debounced sync after local edits. */
export function scheduleSync(delayMs = 1500) {
  if (!getSettings().server) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delayMs);
}

/** When the server's version was last read (once an hour is plenty: it changes when the server is updated). */
let infoReadAt = 0;
async function readServerInfo(url: string) {
  if (Date.now() - infoReadAt < 60 * 60_000) return;
  try {
    const info = await api<ServerInfo>(url, "/server-info", { token: null, timeoutMs: 10_000 });
    infoReadAt = Date.now();
    updateServer({ serverVersion: info.version, apiLevel: info.apiLevel ?? 1, capabilities: info.capabilities });
  } catch {
    /* next sync */
  }
}

/** Read the server's version again on the next sync (e.g. opening Settings). */
export const recheckServer = () => {
  infoReadAt = 0;
};

async function syncOnce(fullOverride = false) {
  migrate();
  const server = getSettings().server!;
  await readServerInfo(server.url);
  const rows = db.getAllSync<CardRow>("SELECT * FROM cards WHERE dirty = 1 OR fav_dirty = 1 OR deleted_at IS NOT NULL");
  const changes = rows.map(toChange);
  const res = await api<SyncResponse>(server.url, "/cards/sync", {
    method: "POST",
    body: { since: fullOverride ? undefined : (server.since ?? undefined), changes },
    timeoutMs: 30_000,
  });

  db.withTransactionSync(() => {
    // Pushed: clear the flags, unless the row changed again while we were talking to the server.
    for (const r of rows) {
      if (r.deleted_at) db.runSync("DELETE FROM cards WHERE id = ? AND deleted_at IS NOT NULL", [r.id]);
      else
        db.runSync(
          "UPDATE cards SET dirty = 0, fav_dirty = 0 WHERE id = ? AND updated_at = ? AND favorite = ? AND archived = ? AND category IS ?",
          [r.id, r.updated_at, r.favorite, r.archived, r.category],
        );
    }
    // Rejected (stale / forbidden / invalid): the server's copy wins.
    for (const { id } of res.rejected) db.runSync("UPDATE cards SET dirty = 0, fav_dirty = 0 WHERE id = ?", [id]);
    for (const c of res.cards) applyServerCard(c);
    for (const id of res.deleted) {
      const row = db.getFirstSync<{ logo_uri: string | null }>("SELECT logo_uri FROM cards WHERE id = ?", [id]);
      deleteLogoFile(row?.logo_uri);
      db.runSync("DELETE FROM cards WHERE id = ?", [id]);
      db.runSync("DELETE FROM widget_cards WHERE card_id = ?", [id]);
    }
  });
  updateServer({ since: res.serverTime });
  notifyCardsChanged("sync");

  // A rejected change means our copy is out of date in a way `since` may not cover: fetch everything once.
  if (res.rejected.length && !fullOverride) await syncOnce(true);
  await syncLogos(server.url);
  if (!fullOverride) await syncOrder(server.url);
}

/**
 * The custom card order lives in the account's preferences, shared with the web and other phones. Changed here:
 * send it. Either way, take what the server then holds: it decides which change is newest (with its own clock, so a
 * phone whose clock runs fast can't pin its order or miss newer ones).
 */
async function syncOrder(url: string) {
  if (!can("cardOrder")) return;
  const mine = getSettings().cardOrder;
  const res = mine.dirty
    ? await api<{ user: User }>(url, "/auth/me/preferences", {
        method: "PATCH",
        body: { cardOrder: mine.ids, cardOrderAt: mine.at ?? new Date().toISOString() },
      })
    : await api<{ user: User }>(url, "/auth/me");
  const theirs: Partial<UserPreferences> = res.user.preferences ?? {};
  if (getSettings().cardOrder !== mine) return; // reordered again meanwhile: the next sync sends that
  const ids = theirs.cardOrder ?? [];
  const at = theirs.cardOrderAt ?? null;
  // Nothing on the server yet (and nothing sent): keep the phone's own.
  if (!at && !mine.dirty) return;
  const same = !mine.dirty && mine.at === at && mine.ids.join() === ids.join();
  if (same) return;
  updateSettings({ cardOrder: { ids, at, dirty: false } });
  if (mine.ids.join() !== ids.join() && getSettings().sort === "custom") void import("@/widgets/refresh").then((m) => m.refreshWidgets());
}

function applyServerCard(c: Card) {
  const local = db.getFirstSync<CardRow>("SELECT * FROM cards WHERE id = ?", [c.id]);
  // A newer edit made here wins, unless it can't be sent any more (no longer allowed to edit the card).
  const mayEdit = c.isOwner || c.access === "contributor";
  const keepLocalFields = !!local?.dirty && local.updated_at > c.updatedAt && mayEdit;
  const access = c.isOwner ? "owner" : (c.access ?? "viewer");
  const households = JSON.stringify(c.households ?? []);
  const lastUsed = [local?.last_used_at, c.lastUsedAt].filter(Boolean).sort().pop() ?? null;
  if (!local) {
    db.runSync(
      `INSERT INTO cards (id, owner_id, owner_name, is_owner, name, number, barcode_format, color, notes, website,
         expires_on, fields, favorite, archived, shared_with_household, has_logo, last_used_at, created_at, updated_at,
         logo_shape, logo_colors, text_color, access, households, category, dirty, fav_dirty, logo_dirty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0)`,
      [
        c.id, c.ownerId, c.ownerName, c.isOwner ? 1 : 0, c.name, c.number, c.barcodeFormat, c.color, c.notes,
        c.website, c.expiresOn, JSON.stringify(c.fields), c.favorite ? 1 : 0, c.archived ? 1 : 0, c.sharedWithHousehold ? 1 : 0,
        c.hasLogo ? 1 : 0, lastUsed, c.createdAt, c.updatedAt, c.logoShape ?? "auto", JSON.stringify(c.logoColors ?? []),
        c.textColor ?? "auto", access, households, c.category ?? null,
      ],
    );
    return;
  }
  db.runSync("UPDATE cards SET access = ?, households = ? WHERE id = ?", [access, households, c.id]);
  if (keepLocalFields) {
    db.runSync("UPDATE cards SET owner_name = ?, has_logo = ?, last_used_at = ? WHERE id = ?", [
      c.ownerName, c.hasLogo ? 1 : 0, lastUsed, c.id,
    ]);
  } else {
    db.runSync(
      `UPDATE cards SET owner_id = ?, owner_name = ?, is_owner = ?, name = ?, number = ?, barcode_format = ?, color = ?,
         notes = ?, website = ?, expires_on = ?, fields = ?, shared_with_household = ?, has_logo = ?, last_used_at = ?,
         created_at = ?, updated_at = ?, logo_shape = ?, logo_colors = COALESCE(?, logo_colors),
         text_color = COALESCE(?, text_color), dirty = 0 WHERE id = ?`,
      [
        c.ownerId, c.ownerName, c.isOwner ? 1 : 0, c.name, c.number, c.barcodeFormat, c.color, c.notes, c.website,
        c.expiresOn, JSON.stringify(c.fields), c.sharedWithHousehold ? 1 : 0, c.hasLogo ? 1 : 0, lastUsed,
        c.createdAt, c.updatedAt, c.logoShape ?? "auto",
        // Servers without card colours don't send them: keep the phone's own.
        c.logoColors ? JSON.stringify(c.logoColors) : null, c.textColor ?? null, c.id,
      ],
    );
  }
  if (!local.fav_dirty) {
    db.runSync("UPDATE cards SET favorite = ? WHERE id = ?", [c.favorite ? 1 : 0, c.id]);
    // Servers without archiving don't send it: keep the phone's own.
    if (c.archived !== undefined) db.runSync("UPDATE cards SET archived = ? WHERE id = ?", [c.archived ? 1 : 0, c.id]);
    // Servers without categories don't send it: keep the phone's own.
    if (c.category !== undefined) db.runSync("UPDATE cards SET category = ? WHERE id = ?", [c.category, c.id]);
  }
}

/** The logo file is there and starts like an image (not empty, not an error page saved by mistake). */
function fileOk(uri: string | null) {
  if (!uri) return false;
  try {
    const f = new File(uri);
    if (!f.exists || !(f.size > 0)) return false;
    const h = f.open();
    try {
      return !!sniff(h.readBytesSync(Math.min(f.size, 1024)));
    } finally {
      h.close();
    }
  } catch {
    return false;
  }
}

/** The last thing that went wrong fetching a logo, for Settings → Debug (logo errors are otherwise silent). */
const LOGO_ERROR = "logo:lastError";
function logoError(r: CardRow, step: string, e?: unknown) {
  const why = e instanceof Error ? e.message : e ? String(e) : "";
  kvSet(LOGO_ERROR, `${new Date().toISOString().slice(0, 16).replace("T", " ")} · ${r.name}: ${step}${why ? ` (${why.slice(0, 200)})` : ""}`);
}
export const lastLogoError = () => kvGet(LOGO_ERROR);

/** Upload changed logos, then download ones the server has that we don't (or that changed). */

/** Fingerprint (FNV-1a and length) of a logo's bytes as the server holds them, kept per card. */
const fingerprint = (b: Uint8Array) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i]!, 0x01000193);
  return `${b.length}:${h >>> 0}`;
};
const serverLogoKey = (id: string) => `logo-server:${id}`;

async function syncLogos(server: string) {
  const token = await getToken();
  const up = db.getAllSync<CardRow>("SELECT * FROM cards WHERE logo_dirty != 0 AND deleted_at IS NULL AND (is_owner = 1 OR access = 'contributor')");
  // One logo at a time, each on its own: a logo the server turns down (or a network hiccup) mustn't hold up the
  // rest of the uploads, or the downloads after them.
  for (const r of up) {
    try {
      if (r.logo_dirty === 1 && r.logo_uri) {
        const file = new File(r.logo_uri);
        if (!file.exists) continue;
        let sentBytes: Uint8Array | null = null;
        const put = async (f: File) => {
          const bytes = await f.bytes();
          const out = await api<{ card: Card }>(server, `/cards/${r.id}/logo`, { method: "PUT", raw: bytes as unknown as BodyInit, token });
          sentBytes = bytes;
          return out;
        };
        let res: { card: Card };
        let uploaded = r.logo_uri;
        try {
          res = await put(file);
        } catch (e) {
          // Too big or a format the server doesn't take (a photo straight from the library, an older logo):
          // re-encode as a small PNG and try once more.
          if (!(e instanceof ApiError && (e.status === 413 || e.status === 415))) throw e;
          const png = await shrinkLogo(r.logo_uri);
          if (png === r.logo_uri) throw e;
          const dest = new File(logoDir(), `${r.id}-${Date.now()}.png`);
          new File(png).copy(dest);
          deleteLogoFile(r.logo_uri);
          db.runSync("UPDATE cards SET logo_uri = ? WHERE id = ? AND logo_uri IS ?", [dest.uri, r.id, r.logo_uri]);
          uploaded = dest.uri;
          res = await put(dest);
        }
        // A newer logo picked while this one uploaded stays dirty and goes next time.
        const sent = db.getFirstSync<{ logo_uri: string | null }>("SELECT logo_uri FROM cards WHERE id = ?", [r.id])?.logo_uri;
        db.runSync(
          `UPDATE cards SET ${sent === uploaded ? "logo_dirty = 0, " : ""}logo_version = ?, updated_at = ?, has_logo = 1 WHERE id = ?`,
          [res.card.updatedAt, res.card.updatedAt, r.id],
        );
        if (sentBytes) kvSet(serverLogoKey(r.id), fingerprint(sentBytes));
      } else if (r.logo_dirty === 2) {
        await api(server, `/cards/${r.id}/logo`, { method: "DELETE", token });
        db.runSync("UPDATE cards SET logo_dirty = 0, has_logo = 0, logo_version = NULL WHERE id = ?", [r.id]);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) throw e;
      /* this one goes again next sync */
    }
  }

  // has_logo = server has one; logo_version = server updatedAt when we fetched it.
  // Also again: logos older versions saved with no extension, in whatever format the server sent.
  const untyped = (uri: string | null) => !!uri && !/\.(png|jpe?g|webp|gif)$/i.test(uri);
  const down = db
    .getAllSync<CardRow>(
      "SELECT * FROM cards WHERE logo_dirty = 0 AND deleted_at IS NULL AND (has_logo = 1 OR logo_uri IS NOT NULL)",
    )
    .filter((r) =>
      r.has_logo
        ? !fileOk(r.logo_uri) || !r.logo_version || r.logo_version !== r.updated_at || untyped(r.logo_uri)
        : !!r.logo_uri,
    );
  let changed = up.length > 0;
  for (const r of down) {
    if (!r.has_logo) {
      const res = db.runSync("UPDATE cards SET logo_uri = NULL, logo_version = NULL WHERE id = ? AND logo_dirty = 0 AND logo_uri IS ?", [r.id, r.logo_uri]);
      if (res.changes) {
        deleteLogoFile(r.logo_uri);
        changed = true;
      }
      continue;
    }
    try {
      // Into the cache first: what the server holds may be WebP, JPEG, GIF or a big PNG (uploaded from the web).
      // It's kept on the phone as a small PNG, like every logo set here, so the app, both widgets and a later
      // upload all get the same well-known format (and a file name that says what it is).
      const tmp = new Directory(Paths.cache, "logo-download");
      if (!tmp.exists) tmp.create({ intermediates: true, idempotent: true });
      const raw = new File(tmp, `${r.id}-${Date.now()}`);
      const task = File.createDownloadTask(`${server}/api/cards/${r.id}/logo`, raw, {
        headers: { Authorization: `Bearer ${token ?? ""}`, "X-Stampcard-Client": "app" },
      });
      const file = await task.downloadAsync();
      if (!file) {
        logoError(r, "download paused");
        continue;
      }
      const bytes = await file.bytes();
      const ext = sniff(bytes);
      if (!ext) {
        logoError(r, `server sent ${bytes.length} bytes that aren't an image`, new TextDecoder().decode(bytes.subarray(0, 80)));
        file.delete();
        continue;
      }
      // The card changed but not its logo (the version follows the card): the same bytes as last time, so keep the
      // file the phone already has. Replacing it on every edit churned files under open screens.
      const print = fingerprint(bytes);
      if (r.logo_uri && kvGet(serverLogoKey(r.id)) === print && fileOk(r.logo_uri)) {
        db.runSync("UPDATE cards SET logo_version = ? WHERE id = ? AND logo_dirty = 0 AND logo_uri IS ?", [r.updated_at, r.id, r.logo_uri]);
        try {
          file.delete();
        } catch {
          /* cache */
        }
        continue;
      }
      // A name with the right extension, so whatever reads it next (and the fallback below) knows the format.
      const typed = new File(tmp, `${file.name}.${ext}`);
      file.move(typed);
      const png = await shrinkLogo(typed.uri);
      const dest = new File(logoDir(), `${r.id}-${Date.now()}.${png === typed.uri ? ext : "png"}`);
      new File(png).copy(dest);
      try {
        typed.delete();
        if (png !== typed.uri) new File(png).delete();
      } catch {
        /* cache: cleared by the OS anyway */
      }
      // Only a logo that loads replaces a working copy on the phone: a download that came out unreadable keeps the
      // old one. With no working copy there's nothing to lose, so it's taken anyway (the widgets may still read it).
      if (!fileOk(dest.uri)) {
        logoError(r, "saved copy is empty or not an image");
        try {
          dest.delete();
        } catch {
          /* swept on the next start */
        }
        continue;
      }
      const readable = await Image.loadAsync(dest.uri)
        .then((img) => img.width > 0 && img.height > 0)
        .catch((e: unknown) => {
          logoError(r, "downloaded logo didn't load", e);
          return false;
        });
      if (!readable && fileOk(r.logo_uri)) {
        try {
          dest.delete();
        } catch {
          /* swept on the next start */
        }
        continue;
      }
      // Only if the logo is still the one we set out to replace: a logo picked on the phone while this was
      // downloading wins (it goes up on the next sync).
      const res = db.runSync("UPDATE cards SET logo_uri = ?, logo_version = ? WHERE id = ? AND logo_dirty = 0 AND logo_uri IS ?", [
        dest.uri, r.updated_at, r.id, r.logo_uri,
      ]);
      if (res.changes) {
        deleteLogoFile(r.logo_uri);
        kvSet(serverLogoKey(r.id), print);
        changed = true;
      } else deleteLogoFile(dest.uri);
    } catch (e) {
      logoError(r, "download failed", e); // tried again next sync
    }
  }
  if (changed) notifyCardsChanged("sync");
}

// ---------- connecting / disconnecting ----------

export async function checkServer(input: string): Promise<{ url: string; info: ServerInfo }> {
  const url = normalizeServerUrl(input);
  const info = await api<ServerInfo>(url, "/server-info", { token: null, timeoutMs: 10_000 });
  if (info?.name !== "stampcard") throw new ApiError("That isn't a Stamp Card server", 400);
  return { url, info };
}

type AuthResult = { user: User; token: string };

/** Finish connecting: store the token, link the server, push every local card, pull the server's. */
export async function linkServer(url: string, instanceName: string, auth: AuthResult) {
  await setToken(auth.token);
  recheckServer();
  const s = getSettings();
  const sameAccount = s.server?.url === url && s.server.user.id === auth.user.id;
  migrate();
  // Local cards become this account's cards; everything is pushed (device UUIDs → no duplicates).
  db.runSync("UPDATE cards SET owner_id = ?, owner_name = ?, dirty = 1, fav_dirty = 1 WHERE is_owner = 1", [
    auth.user.id,
    auth.user.name,
  ]);
  db.runSync("UPDATE cards SET logo_dirty = 1 WHERE is_owner = 1 AND logo_uri IS NOT NULL AND logo_version IS NULL");
  updateSettings({
    onboarded: true,
    server: {
      url,
      instanceName,
      user: { id: auth.user.id, name: auth.user.name, email: auth.user.email },
      since: sameAccount ? (s.server?.since ?? null) : null,
      needsReconnect: false,
    },
  });
  notifyCardsChanged("sync");
  await syncNow();
}

/**
 * Connecting uploads this phone's own cards to the account. On a demo server that account is shared with everyone
 * trying it, so refuse while the phone holds cards of its own (unless they came from this same demo).
 */
export function guardDemo(url: string, info: ServerInfo) {
  if (!info.demo || getSettings().server?.url === url) return;
  migrate();
  const own = db.getFirstSync<{ n: number }>("SELECT COUNT(*) AS n FROM cards WHERE is_owner = 1 AND deleted_at IS NULL")?.n ?? 0;
  if (own > 0) {
    throw new ApiError(
      "This is a public demo: connecting would upload the cards on this phone to an account anyone can see. Try the demo on the web, or on a phone with no cards.",
      400,
    );
  }
}

/** Sign in to a demo server's shared demo account. */
export async function demoLogin(serverInput: string) {
  const { url, info } = await checkServer(serverInput);
  guardDemo(url, info);
  const auth = await api<AuthResult>(url, "/auth/demo", { method: "POST", token: null });
  await linkServer(url, info.instanceName, auth);
}

export async function pairWithCode(serverInput: string, code: string) {
  const { url, info } = await checkServer(serverInput);
  guardDemo(url, info);
  const auth = await api<AuthResult>(url, "/auth/exchange", { method: "POST", body: { code }, token: null });
  await linkServer(url, info.instanceName, auth);
}

export async function loginWithPassword(serverInput: string, email: string, password: string) {
  const { url, info } = await checkServer(serverInput);
  guardDemo(url, info);
  const auth = await api<AuthResult>(url, "/auth/login", { method: "POST", body: { email, password }, token: null });
  await linkServer(url, info.instanceName, auth);
}

export async function exchangeSsoCode(url: string, instanceName: string, code: string) {
  const auth = await api<AuthResult>(url, "/auth/oidc/exchange", { method: "POST", body: { code }, token: null });
  await linkServer(url, instanceName, auth);
}

/** Count of changes that haven't reached the server yet. */
export function pendingCount(): number {
  migrate();
  return (
    db.getFirstSync<{ n: number }>(
      "SELECT COUNT(*) AS n FROM cards WHERE dirty = 1 OR fav_dirty = 1 OR logo_dirty != 0 OR deleted_at IS NOT NULL",
    )?.n ?? 0
  );
}

/**
 * Back to on-this-device mode. Cards you own stay (and stay marked unsynced, so they go up if you connect again);
 * cards other people shared with you leave with the server. Unsent deletions are applied locally.
 */
export async function disconnect() {
  const token = await getToken();
  const server = getSettings().server;
  if (server && token) void api(server.url, "/auth/logout", { method: "POST", token, timeoutMs: 5000 }).catch(() => {});
  await setToken(null);
  migrate();
  db.withTransactionSync(() => {
    for (const r of db.getAllSync<{ logo_uri: string | null }>("SELECT logo_uri FROM cards WHERE is_owner = 0"))
      deleteLogoFile(r.logo_uri);
    db.runSync("DELETE FROM cards WHERE is_owner = 0 OR deleted_at IS NOT NULL");
    db.runSync("UPDATE cards SET owner_id = 'local', dirty = 1, logo_version = NULL, logo_dirty = CASE WHEN logo_uri IS NULL THEN 0 ELSE 1 END");
    db.runSync("DELETE FROM widget_cards WHERE card_id NOT IN (SELECT id FROM cards)");
  });
  updateSettings((s) => ({ server: null, name: s.name || s.server?.user.name || "" }));
  setState({ lastError: null, offline: false, lastSyncedAt: null });
  notifyCardsChanged("sync");
}

// ---------- logo diagnostics (Settings → Debug) ----------

/** How many cards have a logo on this phone, on the server (as last synced), and waiting to upload. */
export function logoStats() {
  migrate();
  const r = db.getFirstSync<{ cards: number; here: number; server: number; waiting: number }>(
    `SELECT COUNT(*) AS cards,
       SUM(CASE WHEN logo_uri IS NOT NULL THEN 1 ELSE 0 END) AS here,
       SUM(CASE WHEN has_logo = 1 THEN 1 ELSE 0 END) AS server,
       SUM(CASE WHEN logo_dirty != 0 THEN 1 ELSE 0 END) AS waiting
     FROM cards WHERE deleted_at IS NULL`,
  );
  // Logos the database points at whose file isn't there (or is empty): shown as the card's initial.
  const files = db.getAllSync<{ logo_uri: string }>("SELECT logo_uri FROM cards WHERE logo_uri IS NOT NULL AND deleted_at IS NULL");
  const missing = files.filter(({ logo_uri }) => !fileOk(logo_uri)).length;
  return { cards: r?.cards ?? 0, here: r?.here ?? 0, server: r?.server ?? 0, waiting: r?.waiting ?? 0, missing, error: lastLogoError() };
}

/** Fetch every logo the server has again (replacing this phone's copies), then sync. */
export function redownloadLogos() {
  migrate();
  db.runSync("UPDATE cards SET logo_version = NULL WHERE logo_dirty = 0 AND has_logo = 1 AND deleted_at IS NULL");
  return syncNow();
}
