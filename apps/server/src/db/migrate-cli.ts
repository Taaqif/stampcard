import { runMigrations } from "./migrate";
import { sqlClient } from "./index";

await runMigrations();
console.log("Migrations applied");
await sqlClient.end();
