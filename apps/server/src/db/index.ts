import { mkdirSync } from "node:fs";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

/**
 * Postgres is the database. As a lighter alternative for small instances and demos it can run embedded, inside the
 * app, with PGlite: DATABASE_URL=file:./data keeps it in that folder, DATABASE_URL=memory: keeps nothing between
 * restarts. Same schema, queries and migrations either way; PGlite is only loaded when asked for.
 */
const url = env.DATABASE_URL;
export const embedded = /^(file|memory):/i.test(url);

type Db = PostgresJsDatabase<typeof schema>;
let db: Db;
let closeDb: () => Promise<void>;

if (embedded) {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle: drizzlePglite } = await import("drizzle-orm/pglite");
  const dir = /^memory:/i.test(url) ? undefined : url.replace(/^file:(\/\/)?/i, "");
  if (dir) mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  // The PGlite driver has the same query API; typed as the main driver so the rest of the server has one type.
  db = drizzlePglite(client, { schema }) as unknown as Db;
  closeDb = () => client.close();
} else {
  const sqlClient = postgres(url, { max: 10, onnotice: () => {} });
  db = drizzle(sqlClient, { schema });
  closeDb = () => sqlClient.end({ timeout: 5 });
}

export { closeDb, db, schema };
