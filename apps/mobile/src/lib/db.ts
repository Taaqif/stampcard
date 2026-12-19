import * as SQLite from "expo-sqlite";

/**
 * The phone's own copy of everything. The app reads and writes only this database; the server (if any) is a
 * sync target. Opened synchronously so the first frame already has the cards — no loading state, no network.
 */
export const db = SQLite.openDatabaseSync("stampcard.db");

const MIGRATIONS: string[] = [
  `
  CREATE TABLE cards (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT,
    owner_name TEXT NOT NULL DEFAULT '',
    is_owner INTEGER NOT NULL DEFAULT 1,
    name TEXT NOT NULL,
    number TEXT NOT NULL,
    barcode_format TEXT,
    color TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    website TEXT NOT NULL DEFAULT '',
    expires_on TEXT,
    fields TEXT NOT NULL DEFAULT '[]',
    favorite INTEGER NOT NULL DEFAULT 0,
    shared_with_household INTEGER NOT NULL DEFAULT 0,
    logo_uri TEXT,
    logo_version TEXT,
    has_logo INTEGER NOT NULL DEFAULT 0,
    last_used_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    dirty INTEGER NOT NULL DEFAULT 1,
    fav_dirty INTEGER NOT NULL DEFAULT 0,
    logo_dirty INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  CREATE TABLE widget_cards (widget_id INTEGER PRIMARY KEY NOT NULL, card_id TEXT NOT NULL);
  `,
  // How the logo is framed: auto | circle | rounded | rect.
  `ALTER TABLE cards ADD COLUMN logo_shape TEXT NOT NULL DEFAULT 'auto';`,
  // Archived (put away, not deleted). Per user on the server; sent with the favourite (fav_dirty covers both).
  `ALTER TABLE cards ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;`,
  // Colours from the logo (JSON array of #rrggbb), offered as the card's colours; text colour: auto | light | dark.
  `ALTER TABLE cards ADD COLUMN logo_colors TEXT NOT NULL DEFAULT '[]';
   ALTER TABLE cards ADD COLUMN text_color TEXT NOT NULL DEFAULT 'auto';`,
  // Sharing: what this user may do with the card (owner | contributor | viewer; NULL = from is_owner), and the
  // households it's in that this user can see (JSON array of {id, name}).
  `ALTER TABLE cards ADD COLUMN access TEXT;
   ALTER TABLE cards ADD COLUMN households TEXT NOT NULL DEFAULT '[]';`,
  // This user's category for the card (per user on the server, sent with the favourite: fav_dirty covers it too).
  `ALTER TABLE cards ADD COLUMN category TEXT;`,
];

let migrated = false;
/** Idempotent; safe to call from the app and from widget background tasks. */
export function migrate() {
  if (migrated) return;
  db.execSync("PRAGMA journal_mode = WAL;");
  const row = db.getFirstSync<{ user_version: number }>("PRAGMA user_version");
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    db.withTransactionSync(() => {
      db.execSync(MIGRATIONS[version]!);
      db.execSync(`PRAGMA user_version = ${version + 1}`);
    });
    version++;
  }
  migrated = true;
}

// ---------- key/value settings ----------

export function kvGet(key: string): string | null {
  migrate();
  return db.getFirstSync<{ value: string }>("SELECT value FROM kv WHERE key = ?", [key])?.value ?? null;
}

export function kvSet(key: string, value: string | null) {
  migrate();
  if (value === null) db.runSync("DELETE FROM kv WHERE key = ?", [key]);
  else db.runSync("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, value]);
}
