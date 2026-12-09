import "../lib/env.js";

import postgres from "postgres";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { mkdirSync } from "node:fs";
import * as schema from "./schema.js";

const dbUrl = process.env.DATABASE_URL || "pglite://./.pglite";
const isPglite = !dbUrl.startsWith("postgres://") && !dbUrl.startsWith("postgresql://");

function createDb() {
  if (isPglite) {
    if (process.env.NODE_ENV === "production") {
      console.error("[db] WARNING: Using local PGlite in production. Set DATABASE_URL to a managed PostgreSQL URL.");
    }
    const dataDir = dbUrl.replace(/^pglite:\/\//, "") || "./.pglite";
    mkdirSync(dataDir, { recursive: true });
    const client = new PGlite(dataDir);
    return drizzlePglite(client, { schema });
  }
  const queryClient = postgres(dbUrl);
  return drizzlePostgres(queryClient, { schema });
}

export const db = createDb() as ReturnType<typeof drizzlePostgres<typeof schema>>;
