import { z } from "zod";
import { BARCODE_FORMATS } from "./barcode";

export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Must be a #RRGGBB colour");

export const cardInput = z.object({
  name: z.string().trim().min(1).max(120),
  number: z.string().trim().min(1).max(512),
  barcodeFormat: z.enum(BARCODE_FORMATS).nullable(),
  color: hexColor,
  notes: z.string().max(4000).default(""),
  favorite: z.boolean().default(false),
  sharedWithHousehold: z.boolean().default(false),
});
export type CardInput = z.infer<typeof cardInput>;

export const cardPatch = cardInput.partial();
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
  favorite: boolean;
  sharedWithHousehold: boolean;
  hasLogo: boolean;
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

export type User = {
  id: string;
  email: string;
  name: string;
  role: Role;
  householdId: string | null;
  hasPassword: boolean;
  oidcLinked: boolean;
  createdAt: string;
};

export type Household = { id: string; name: string; members: { id: string; name: string; email: string }[] };

/** Public, unauthenticated server info. Mobile apps call this after the user enters a server URL. */
export type ServerInfo = {
  name: "stampcard";
  version: string;
  instanceName: string;
  auth: {
    local: boolean;
    registration: boolean;
    /** No accounts exist yet: the next sign-up becomes the admin. */
    setupRequired: boolean;
    oidc: { enabled: boolean; buttonLabel: string };
  };
};

export const adminUserPatch = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  role: z.enum(["admin", "user"]).optional(),
  householdId: z.string().uuid().nullable().optional(),
  password: z.string().min(10).max(256).optional(),
});

export const adminUserCreate = registerInput.extend({ role: z.enum(["admin", "user"]).default("user") });

export const householdInput = z.object({ name: z.string().trim().min(1).max(80) });

export type ImportResult = { imported: number; skipped: number; errors: string[] };

// ---------- Sync (mobile local-first) ----------
/**
 * One change from a device. IDs are generated on the device (UUID) so cards created offline
 * keep their identity. Last write wins per card, using the device's `updatedAt`.
 * Deletions are tombstones (`deleted: true`) and stay deleted.
 */
export const syncChange = cardInput.partial().extend({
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
