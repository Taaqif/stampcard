import { runMigrations } from "./migrate";
import { closeDb } from "./index";

await runMigrations();
console.log("Migrations applied");
await closeDb();
