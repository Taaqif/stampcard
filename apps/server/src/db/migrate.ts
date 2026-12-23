import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { db, embedded } from "./index";

/** Migrations folder: next to the bundle in production, ../../drizzle in dev. */
function migrationsFolder() {
  if (process.env.MIGRATIONS_DIR) return process.env.MIGRATIONS_DIR;
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, here.endsWith("dist") ? "../drizzle" : "../../drizzle");
}

export async function runMigrations() {
  if (embedded) {
    const { migrate: migratePglite } = await import("drizzle-orm/pglite/migrator");
    await migratePglite(db as unknown as Parameters<typeof migratePglite>[0], { migrationsFolder: migrationsFolder() });
  } else {
    await migrate(db, { migrationsFolder: migrationsFolder() });
  }
}
