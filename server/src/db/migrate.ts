import "../lib/env.js";

import postgres from "postgres";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { mkdirSync } from "node:fs";

const dbUrl =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.DATABASE_URL ||
  "pglite://./.pglite";
const isPglite = !dbUrl.startsWith("postgres://") && !dbUrl.startsWith("postgresql://");

async function main() {
  console.log("Running migrations...");
  if (isPglite) {
    const dataDir = dbUrl.replace(/^pglite:\/\//, "") || "./.pglite";
    mkdirSync(dataDir, { recursive: true });
    const client = new PGlite(dataDir);
    const db = drizzlePglite(client);
    await migratePglite(db, { migrationsFolder: "./drizzle" });
    await client.close();
  } else {
    const sql = postgres(dbUrl, { max: 1 });
    const db = drizzlePostgres(sql);
    await migratePostgres(db, { migrationsFolder: "./drizzle" });
    await sql.end();
  }
  console.log("Done.");
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
