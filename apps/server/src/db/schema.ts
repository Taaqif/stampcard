import { sql } from "drizzle-orm";
import type { CardField } from "@stampcard/shared";
import {
  boolean,
  customType,
  date,
  integer,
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

/** A group of people sharing cards. Anyone can create as many as they like; members are invited. */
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

/** Each user's own category for a card (shared cards too), like favourites. */
export const cardCategories = pgTable(
  "card_categories",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cardId: uuid("card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.cardId] })],
);

/** Household roles: managers run the household (members, invitations, name) and edit its cards like contributors. */
export const HOUSEHOLD_ROLES = ["manager", "contributor", "viewer"] as const;
/** Roles for a card shared with one person. */
export const SHARE_ROLES = ["contributor", "viewer"] as const;

export const householdMembers = pgTable(
  "household_members",
  {
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: HOUSEHOLD_ROLES }).notNull().default("viewer"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.householdId, t.userId] }), index("household_members_user_idx").on(t.userId)],
);

/** A card shared into a household: every member sees it (and contributors/managers can edit it). */
export const cardHouseholds = pgTable(
  "card_households",
  {
    cardId: uuid("card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.householdId] }), index("card_households_household_idx").on(t.householdId)],
);

/** A card shared with one person (after they accepted the invitation). */
export const cardShares = pgTable(
  "card_shares",
  {
    cardId: uuid("card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: SHARE_ROLES }).notNull().default("viewer"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.userId] }), index("card_shares_user_idx").on(t.userId)],
);

/**
 * An invitation to a household or to one card, for an email address. It waits in that person's Invitations once
 * they sign in with the address; the link (its token, stored hashed) lets whoever has it accept it instead.
 */
export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind", { enum: ["household", "card"] }).notNull(),
    householdId: uuid("household_id").references(() => households.id, { onDelete: "cascade" }),
    cardId: uuid("card_id").references(() => cards.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role", { enum: HOUSEHOLD_ROLES }).notNull(),
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** sha256 of the link's token. */
    tokenHash: text("token_hash").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
  },
  (t) => [uniqueIndex("invites_token_idx").on(t.tokenHash), index("invites_email_idx").on(sql`lower(${t.email})`)],
);

/** A timed public link to one card: anyone with it sees the card (read-only) until it expires or is revoked. */
export const cardLinks = pgTable(
  "card_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cardId: uuid("card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    /** sha256 of the link's token: what a visit is looked up by. */
    tokenHash: text("token_hash").notNull(),
    /**
     * The token itself, so the owner can copy the link again later: encrypted when ENCRYPTION_KEY is set (lib/crypto).
     * A link only shows the card (never secret details) and expires within 90 days, so without a key it's kept as is.
     */
    token: text("token"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Show the card's details and notes too (never secret ones). */
    includeDetails: boolean("include_details").notNull().default(false),
    views: integer("views").notNull().default(0),
    lastViewedAt: ts("last_viewed_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
  },
  (t) => [uniqueIndex("card_links_token_idx").on(t.tokenHash), index("card_links_card_idx").on(t.cardId)],
);

/**
 * Someone lost access to a card that isn't theirs (left a household, a share ended, the card left a household).
 * A sync since then lists these as deleted on that person's devices, unless they can still see the card another way.
 */
export const accessRevocations = pgTable(
  "access_revocations",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cardId: uuid("card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    at: ts("at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.cardId] })],
);
