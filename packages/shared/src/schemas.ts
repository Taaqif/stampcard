import { z } from "zod";
import { BARCODE_FORMATS } from "./barcode";
import { TEXT_COLORS, type TextColor } from "./color";
import { LOGO_SHAPES, type LogoShape } from "./logo-shape";

export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Must be a #RRGGBB colour");

/** Extra label/value pairs on a card (PIN, balance, member number…). `secret` values are masked until revealed. */
export const cardField = z.object({
  label: z.string().trim().min(1).max(40),
  value: z.string().trim().max(500),
  secret: z.boolean().default(false),
});
export type CardField = z.infer<typeof cardField>;

/** Common extra fields offered as one-tap presets. */
export const FIELD_PRESETS: { label: string; secret?: boolean; placeholder: string }[] = [
  { label: "PIN", secret: true, placeholder: "1234" },
  { label: "Balance", placeholder: "$25.00" },
  { label: "Points", placeholder: "1,250" },
  { label: "Member no.", placeholder: "A-12345" },
  { label: "Tier", placeholder: "Gold" },
];

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

/** Card columns with no defaults: the base for partial updates. */
const cardShape = {
  name: z.string().trim().min(1).max(120),
  number: z.string().trim().min(1).max(512),
  barcodeFormat: z.enum(BARCODE_FORMATS).nullable(),
  color: hexColor,
  notes: z.string().max(4000),
  /** Merchant website (optional). Used to look up a logo; shown as a link on the card. */
  website: z.string().trim().max(2048),
  /** Expiry date (YYYY-MM-DD), if the card has one. */
  expiresOn: isoDate.nullable(),
  fields: z.array(cardField).max(20),
  /** How the logo is framed ("auto" = best guess from its proportions). */
  logoShape: z.enum(LOGO_SHAPES),
  /** Colours taken from the logo (and the site's theme colour), offered as the card's colour choices. */
  logoColors: z.array(hexColor).max(8),
  /** Text on the card: auto (black or white for contrast), light (white) or dark (black). */
  textColor: z.enum(TEXT_COLORS),
  favorite: z.boolean(),
  /** Put away: kept, but out of the wallet and widgets (per user, like favourites). */
  archived: z.boolean(),
  /** The user's own category for the card (per user, like favourites); null: none. */
  category: z.string().trim().max(40).nullable(),
  sharedWithHousehold: z.boolean(),
};

/** Creating a card: optional columns get defaults. */
export const cardInput = z.object({
  ...cardShape,
  notes: cardShape.notes.default(""),
  website: cardShape.website.default(""),
  expiresOn: cardShape.expiresOn.default(null),
  fields: cardShape.fields.default([]),
  logoShape: cardShape.logoShape.default("auto"),
  logoColors: cardShape.logoColors.default([]),
  textColor: cardShape.textColor.default("auto"),
  favorite: cardShape.favorite.default(false),
  archived: cardShape.archived.default(false),
  category: cardShape.category.default(null),
  // Old apps still send it; ignored since households are chosen on the card's sharing screen.
  sharedWithHousehold: cardShape.sharedWithHousehold.optional(),
});
export type CardInput = z.infer<typeof cardInput>;

/**
 * Updating a card: only the keys sent. Built from the default-free shape on purpose: zod v4's .partial() keeps
 * .default()s, so cardInput.partial() would reset every unsent column (a favourite toggle wiping notes/fields).
 */
export const cardPatch = z.object(cardShape).partial();
export type CardPatch = z.infer<typeof cardPatch>;

export type Card = {
  id: string;
  ownerId: string;
  ownerName: string;
  isOwner: boolean;
  name: string;
  number: string;
  barcodeFormat: (typeof BARCODE_FORMATS)[number] | null;
  color: string;
  notes: string;
  website: string;
  expiresOn: string | null;
  fields: CardField[];
  logoShape: LogoShape;
  /** Absent from servers older than the "cardColors" capability. */
  logoColors?: string[];
  textColor?: TextColor;
  favorite: boolean;
  archived: boolean;
  /** This user's category for it, or null (absent from servers older than the "categories" capability). */
  category?: string | null;
  sharedWithHousehold: boolean;
  hasLogo: boolean;
  /**
   * What this user may do with the card: owner (everything), contributor (edit it), viewer (look). Absent from
   * servers older than the "sharing" capability: there, only the owner could edit.
   */
  access?: CardAccess;
  /** The households the card is in that this user can see (absent from servers older than "sharing"). */
  households?: { id: string; name: string }[];
  /** Owner only: people it's shared with one by one, and its public links still open. */
  peopleCount?: number;
  linkCount?: number;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export const loginInput = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(256),
});

export const registerInput = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(1).max(80),
  password: z.string().min(10, "Use at least 10 characters").max(256),
});

export const changePasswordInput = z.object({
  currentPassword: z.string().max(256).optional(),
  newPassword: z.string().min(10, "Use at least 10 characters").max(256),
});

export type Role = "admin" | "user";

// ---------- User preferences (saved per account, shared by web + mobile) ----------
export const WALLET_LAYOUTS = ["centered", "card", "list"] as const;
export type WalletLayout = (typeof WALLET_LAYOUTS)[number];

/** "custom": the order the user dragged the cards into (cardOrder below), shared by web and app. */
export const WALLET_SORTS = ["name", "recent", "custom"] as const;
export type WalletSort = (typeof WALLET_SORTS)[number];

export const userPreferences = z.object({
  // "compact" was merged into "list".
  walletLayout: z.preprocess((v) => (v === "compact" ? "list" : v), z.enum(WALLET_LAYOUTS).catch("list")).default(
    "list",
  ),
  walletSort: z.enum(WALLET_SORTS).catch("name").default("name"),
  /** Show the cards in groups by category (favourites still first). */
  walletGroup: z.boolean().catch(false).default(false),
  /** The custom order: card ids, first first. Cards not in it (new ones) go after, newest first. */
  cardOrder: z.array(z.string().uuid()).max(5000).catch([]).default([]),
  /** When cardOrder last changed (client time): the newest change wins between web and phones. */
  cardOrderAt: z.string().datetime({ offset: true }).nullable().catch(null).default(null),
});
export type UserPreferences = z.infer<typeof userPreferences>;
export const userPreferencesPatch = z.object({
  walletLayout: z.enum(WALLET_LAYOUTS).optional(),
  walletSort: z.enum(WALLET_SORTS).optional(),
  walletGroup: z.boolean().optional(),
  cardOrder: z.array(z.string().uuid()).max(5000).optional(),
  cardOrderAt: z.string().datetime({ offset: true }).optional(),
});

export type User = {
  id: string;
  email: string;
  name: string;
  role: Role;
  hasPassword: boolean;
  oidcLinked: boolean;
  preferences: UserPreferences;
  createdAt: string;
};

/** A household as the admin sees it (to look over and remove; members run their own). */
export type AdminHousehold = { id: string; name: string; members: { id: string; name: string; email: string; role: HouseholdRole }[]; cardCount: number };

/** Public, unauthenticated server info. Mobile apps call this after the user enters a server URL. */
export type ServerInfo = {
  name: "stampcard";
  version: string;
  /** API_LEVEL of this server (absent on servers older than the check). */
  apiLevel?: number;
  instanceName: string;
  auth: {
    local: boolean;
    registration: boolean;
    /** No accounts exist yet: the next sign-up becomes the admin. */
    setupRequired: boolean;
    oidc: { enabled: boolean; buttonLabel: string };
  };
  features: { logoLookup: boolean; publicLinks?: boolean };
  /** A public demo instance: sign in with "Try the demo" (POST /api/auth/demo); everything resets regularly. */
  demo?: { resetMinutes: number; nextResetAt: string | null };
  /** What this server supports (see CAPABILITIES in version.ts). Absent on servers older than the list. */
  capabilities?: string[];
};

export const adminUserPatch = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  role: z.enum(["admin", "user"]).optional(),
  password: z.string().min(10).max(256).optional(),
});

export const adminUserCreate = registerInput.extend({ role: z.enum(["admin", "user"]).default("user") });

export type ImportResult = { imported: number; skipped: number; errors: string[] };

// ---------- Sync (mobile local-first) ----------
/**
 * One change from a device. IDs are generated on the device (UUID) so cards created offline
 * keep their identity. Last write wins per card, using the device's `updatedAt`.
 * Deletions are tombstones (`deleted: true`) and stay deleted.
 */
export const syncChange = cardPatch.extend({
  id: z.string().uuid(),
  updatedAt: z.string().datetime({ offset: true }),
  deleted: z.boolean().default(false),
});
export type SyncChange = z.infer<typeof syncChange>;

export const syncRequest = z.object({
  /** serverTime from the previous sync; omit for a full download. */
  since: z.string().datetime({ offset: true }).optional(),
  changes: z.array(syncChange).max(2000).default([]),
});
export type SyncRequest = z.infer<typeof syncRequest>;

export type SyncResponse = {
  serverTime: string;
  /** Changed cards since `since` (after applying this request's changes). */
  cards: Card[];
  deleted: string[];
  /** Change ids not applied, with the reason (e.g. server copy is newer, not owner). */
  rejected: { id: string; reason: "stale" | "forbidden" | "invalid" }[];
};

export type PairingCode = { code: string; expiresAt: string; server: string };

// ---------- Logo lookup ----------
export type LogoCandidate = {
  /** data: URL of the image (PNG/JPEG/WebP/GIF/ICO). */
  dataUrl: string;
  mime: string;
  width: number;
  height: number;
  /** "icon" = the site's own icons; "social" = og:image-style share pictures. */
  kind: "icon" | "social";
  source: string;
};
export type LogoLookupResult = {
  themeColor: string | null;
  /** Best first; the first one is the recommendation. */
  candidates: LogoCandidate[];
};

/**
 * Sort by a custom order (card ids, first first). Cards missing from it (added since it was set) go after the
 * ordered ones, newest first, so a new card is easy to find and drag into place.
 */
export function byCustomOrder<C extends { id: string; createdAt: string }>(order: readonly string[]) {
  const at = new Map(order.map((id, i) => [id, i]));
  return (a: C, b: C) => {
    const ia = at.get(a.id);
    const ib = at.get(b.id);
    if (ia !== undefined && ib !== undefined) return ia - ib;
    if (ia !== undefined) return -1;
    if (ib !== undefined) return 1;
    return b.createdAt.localeCompare(a.createdAt);
  };
}

/**
 * The full order after dragging `moved` (the ids of one section, in their new order) within `all` (the whole list
 * as shown): the section's slots keep their places among the rest, refilled in the new order.
 */
export function reorderWithin(all: readonly string[], moved: readonly string[]): string[] {
  const inSection = new Set(moved);
  let k = 0;
  return all.map((id) => (inSection.has(id) ? moved[k++]! : id));
}

// ---------- Sharing: households, people, invitations, public links ----------

export const HOUSEHOLD_ROLES = ["manager", "contributor", "viewer"] as const;
export type HouseholdRole = (typeof HOUSEHOLD_ROLES)[number];
export const SHARE_ROLES = ["contributor", "viewer"] as const;
export type ShareRole = (typeof SHARE_ROLES)[number];
export type CardAccess = "owner" | ShareRole;

export const HOUSEHOLD_ROLE_LABELS: Record<HouseholdRole, string> = {
  manager: "Manager",
  contributor: "Contributor",
  viewer: "Viewer",
};

export const householdInput = z.object({ name: z.string().trim().min(1).max(80) });
export const householdInviteInput = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(HOUSEHOLD_ROLES).default("viewer"),
});
export const memberRoleInput = z.object({ role: z.enum(HOUSEHOLD_ROLES) });
export const shareInviteInput = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(SHARE_ROLES).default("viewer"),
});
export const shareRoleInput = z.object({ role: z.enum(SHARE_ROLES) });
/** A public link: open until `expiresAt` (at most 90 days ahead). */
export const cardLinkInput = z.object({
  expiresAt: z.string().datetime({ offset: true }),
  includeDetails: z.boolean().default(false),
});

export type HouseholdMember = { id: string; name: string; email: string; role: HouseholdRole };
export type PendingInvite = { id: string; email: string; role: HouseholdRole; expiresAt: string; invitedBy: string };
export type Household = {
  id: string;
  name: string;
  /** This user's role in it. */
  role: HouseholdRole;
  members: HouseholdMember[];
  /** Waiting invitations (managers only; empty for others). */
  invites: PendingInvite[];
  cardCount: number;
};

/** An invitation waiting for this user (or shown on an invite link before accepting). */
export type IncomingInvite = {
  id: string;
  kind: "household" | "card";
  /** The household's or the card's name. */
  name: string;
  /** For a card: its colour, so the invitation can show it. */
  color?: string;
  role: HouseholdRole;
  invitedBy: string;
  expiresAt: string;
};

export type CardLink = {
  id: string;
  /** The link to copy (null for links made before it was kept). */
  url: string | null;
  createdAt: string;
  expiresAt: string;
  includeDetails: boolean;
  views: number;
  lastViewedAt: string | null;
};

/** Everything about who a card is shared with (its owner only). */
export type CardSharing = {
  /** The owner's households, and whether the card is in each. */
  households: { id: string; name: string; shared: boolean; memberCount: number }[];
  people: { id: string; name: string; email: string; role: ShareRole }[];
  invites: PendingInvite[];
  links: CardLink[];
  /** Public links are allowed on this server. */
  linksEnabled: boolean;
  /** A demo server (where public links are always off). */
  demo?: boolean;
};

/** A card as a public link shows it: nothing about its owner or account. */
export type PublicCard = {
  name: string;
  number: string;
  barcodeFormat: Card["barcodeFormat"];
  color: string;
  textColor: TextColor;
  logoShape: LogoShape;
  /** data: URL of the logo, if it has one. */
  logo: string | null;
  fields: CardField[];
  notes: string;
  expiresOn: string | null;
  linkExpiresAt: string;
};
