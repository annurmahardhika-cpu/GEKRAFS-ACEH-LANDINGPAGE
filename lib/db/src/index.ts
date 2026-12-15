import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

// On Vercel every serverless instance keeps its own pool. A single connection
// per instance avoids exhausting the free Neon connection limit when several
// functions scale up at once.
const isServerless = process.env.VERCEL === "1";

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: isServerless ? 1 : 10,
  idleTimeoutMillis: isServerless ? 1000 : 10000,
});
export const db = drizzle(pool, { schema });

export * from "./schema";
