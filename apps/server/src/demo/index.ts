import type { CardField } from "@stampcard/shared";
import { sql } from "drizzle-orm";
import type { Context, MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "../auth/session";
import { db, schema } from "../db";
import { env } from "../env";
import { DEMO_LOGOS } from "./logos";

/**
 * Demo mode (DEMO_MODE=true): a public instance anyone can try. Visitors sign in as one shared demo account
 * ("Try the demo"), everything is wiped and seeded again every DEMO_RESET_MINUTES, and what could reach outside the
 * demo or lock others out is off: sign-up, password changes, the admin area, logo lookups and public links.
 */

export const DEMO_EMAIL = "demo@stampcard.app";
const SAM_EMAIL = "sam@stampcard.app";

let nextReset: Date | null = null;
export const demoNextReset = () => nextReset;

type Seed = {
  name: string;
  number: string;
  format: string;
  color: string;
  logo: keyof typeof DEMO_LOGOS;
  category?: string;
  favorite?: boolean;
  fields?: Omit<CardField, "secret">[];
  expiresInDays?: number;
  notes?: string;
  /** Owned by Sam and shared with the household (shows as shared by Sam). */
  sam?: boolean;
  /** One of Alex's, shared with the household. */
  household?: boolean;
};

const CARDS: Seed[] = [
  { name: "Bean & Bloom Coffee", number: "BB-20417733", format: "QR_CODE", color: "#6F4E37", logo: "bean", category: "Food & drink", favorite: true, fields: [{ label: "Stamps", value: "8 of 10" }, { label: "Member no.", value: "BB-20417733" }], notes: "Every 10th coffee is free." },
  { name: "FreshFields Market", number: "4006381333931", format: "EAN_13", color: "#2E7D32", logo: "leaf", category: "Groceries", favorite: true, household: true, fields: [{ label: "Points", value: "1,250" }] },
  { name: "Harbour Fitness", number: "HF-5510-2291", format: "CODE_128", color: "#00897B", logo: "wave", category: "Membership" },
  { name: "Peak Climbing", number: "PC-77120", format: "CODE_128", color: "#E8590C", logo: "peak", category: "Membership", expiresInDays: 6 },
  { name: "Northside Library", number: "21987000412345", format: "CODABAR", color: "#3949AB", logo: "library", category: "Membership" },
  { name: "Corner Books", number: "9780306406157", format: "EAN_13", color: "#5E35B1", logo: "book", category: "Shopping", fields: [{ label: "Points", value: "320" }] },
  { name: "Kiln Bakery", number: "KILN-0042", format: "QR_CODE", color: "#F4B63F", logo: "loaf", category: "Shopping", sam: true, fields: [{ label: "Stamps", value: "3 of 8" }] },
  { name: "Petal & Stem", number: "036000291452", format: "UPC_A", color: "#C2185B", logo: "flower", category: "Shopping" },
  { name: "Skyline Air", number: "SKY20417733", format: "CODE_128", color: "#1D4ED8", logo: "plane", category: "Travel", fields: [{ label: "Tier", value: "Gold" }] },
  { name: "Coastline Rail", number: "CR-4410-9921", format: "PDF_417", color: "#0E7490", logo: "rail", category: "Travel" },
  { name: "Metro Fuel", number: "7012345678901", format: "EAN_13", color: "#1F2937", logo: "drop", category: "Travel" },
];

const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

/** Wipe every account and card, then seed the demo account, a household with Sam in it, and made-up cards. */
export async function resetDemo() {
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`TRUNCATE users, households, sessions, auth_flows, cards, card_favorites, card_archives, card_categories, household_members, card_households, card_shares, invites, card_links, access_revocations CASCADE`,
    );
    const [alex, sam] = await tx
      .insert(schema.users)
      .values([
        { email: DEMO_EMAIL, name: "Alex Morgan", role: "user", preferences: { walletLayout: "card", walletGroup: true } },
        { email: SAM_EMAIL, name: "Sam Lee", role: "user" },
      ])
      .returning();
    const [home] = await tx.insert(schema.households).values({ name: "Home" }).returning();
    await tx.insert(schema.householdMembers).values([
      { householdId: home!.id, userId: alex!.id, role: "manager" },
      { householdId: home!.id, userId: sam!.id, role: "contributor" },
    ]);
    for (const c of CARDS) {
      const [card] = await tx
        .insert(schema.cards)
        .values({
          ownerId: c.sam ? sam!.id : alex!.id,
          name: c.name,
          number: c.number,
          barcodeFormat: c.format,
          color: c.color,
          notes: c.notes ?? "",
          expiresOn: c.expiresInDays == null ? null : day(c.expiresInDays),
          fields: (c.fields ?? []).map((f) => ({ ...f, secret: false })),
          logoShape: "circle",
          logo: Buffer.from(DEMO_LOGOS[c.logo], "base64"),
          logoMime: "image/png",
        })
        .returning({ id: schema.cards.id });
      if (c.sam || c.household) await tx.insert(schema.cardHouseholds).values({ cardId: card!.id, householdId: home!.id });
      if (c.favorite) await tx.insert(schema.cardFavorites).values({ userId: alex!.id, cardId: card!.id });
      if (c.category) await tx.insert(schema.cardCategories).values({ userId: alex!.id, cardId: card!.id, category: c.category });
    }
  });
  nextReset = new Date(Date.now() + env.DEMO_RESET_MINUTES * 60_000);
  console.log(`Demo data reset; next reset at ${nextReset.toISOString()}`);
}

/** Seed now, then again every DEMO_RESET_MINUTES. */
export async function startDemo() {
  await resetDemo();
  setInterval(() => void resetDemo().catch((err) => console.error("Demo reset failed:", err)), env.DEMO_RESET_MINUTES * 60_000).unref();
}

/** The demo account, for "Try the demo". */
export async function demoUser() {
  const [user] = await db.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${DEMO_EMAIL}`);
  if (!user) throw new HTTPException(503, { message: "The demo is being reset, try again in a moment" });
  return user;
}

/** Turns away what the demo doesn't allow, with a clear message. */
const BLOCKED: [method: string | null, path: RegExp][] = [
  ["POST", /^\/api\/auth\/register$/],
  ["POST", /^\/api\/auth\/password$/],
  [null, /^\/api\/admin(\/|$)/],
];
export const demoGuard: MiddlewareHandler<AppEnv> = async (c: Context, next) => {
  if (env.DEMO_MODE && BLOCKED.some(([m, p]) => (!m || m === c.req.method) && p.test(c.req.path))) {
    throw new HTTPException(403, { message: "Not available in the demo" });
  }
  await next();
};
