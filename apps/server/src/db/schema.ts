import { sql } from "drizzle-orm";
import type { CardField } from "@stampcard/shared";
import {
  boolean,
  customType,
  date,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const households = pgTable("households", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash"),
    role: text("role", { enum: ["admin", "user"] }).notNull().default("user"),
    householdId: uuid("household_id").references(() => households.id, { onDelete: "set null" }),
    /** `${issuer}|${sub}` — stable OIDC identity */
    oidcSubject: text("oidc_subject"),
    /** UI preferences (wallet layout…); validated/defaulted by `userPreferences` on read. */
    preferences: jsonb("preferences").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("users_email_idx").on(sql`lower(${t.email})`),
    uniqueIndex("users_oidc_subject_idx").on(t.oidcSubject),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    /** sha256(token), hex. Raw token never stored. */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["web", "app"] }).notNull().default("web"),
    userAgent: text("user_agent"),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Short-lived OIDC login state and one-time mobile exchange codes. */
export const authFlows = pgTable("auth_flows", {
  id: text("id").primaryKey(),
  kind: text("kind", { enum: ["oidc_state", "app_code"] }).notNull(),
  codeVerifier: text("code_verifier"),
  nonce: text("nonce"),
  /** For oidc_state: where to send the user after login ("web" or an app redirect URI). */
  returnTo: text("return_to"),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
});

export const cards = pgTable(
  "cards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    number: text("number").notNull(),
    barcodeFormat: text("barcode_format"),
    color: text("color").notNull().default("#111111"),
    notes: text("notes").notNull().default(""),
    website: text("website").notNull().default(""),
    expiresOn: date("expires_on", { mode: "string" }),
    fields: jsonb("fields").$type<CardField[]>().notNull().default([]),
    /** circle | rounded | rect, or auto (best guess from the logo's proportions). */
    logoShape: text("logo_shape").notNull().default("auto"),
    /** Colours from the logo (and the site's theme colour), offered as the card's colour choices. */
    logoColors: jsonb("logo_colors").$type<string[]>().notNull().default([]),
    /** Text on the card: auto (black or white for contrast) | light | dark. */
    textColor: text("text_color").notNull().default("auto"),
    sharedWithHousehold: boolean("shared_with_household").notNull().default(false),
    logo: bytea("logo"),
    logoMime: text("logo_mime"),
    lastUsedAt: ts("last_used_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    /** Last edit time (device clock for synced edits). Drives last-write-wins. */
    updatedAt: ts("updated_at").notNull().defaultNow(),
    /** Server write time. Drives `since` queries, so edits made offline on a lagging clock aren't missed. */
    modifiedAt: ts("modified_at").notNull().defaultNow(),
    /** Soft delete so offline clients can sync removals. */
    deletedAt: ts("deleted_at"),
  },
  (t) => [index("cards_owner_idx").on(t.ownerId), index("cards_modified_idx").on(t.modifiedAt)],
);

/** Favourites are per user, so household members can each pick their own widget cards. */
export const cardFavorites = pgTable(
  "card_favorites",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cardId: uuid("card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.cardId] })],
);

/** Archived cards are per user too: put away out of the wallet and widgets, not deleted. */
export const cardArchives = pgTable(
  "card_archives",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cardId: uuid("card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.cardId] })],
);
