import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { db } from "./index";

/** Migrations folder: next to the bundle in production, ../../drizzle in dev. */
function migrationsFolder() {
  if (process.env.MIGRATIONS_DIR) return process.env.MIGRATIONS_DIR;
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, here.endsWith("dist") ? "../drizzle" : "../../drizzle");
}

export async function runMigrations() {
  await migrate(db, { migrationsFolder: migrationsFolder() });
}
