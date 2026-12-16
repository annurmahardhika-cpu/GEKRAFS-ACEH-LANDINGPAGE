import { Router, type IRouter } from "express";
import { createHash } from "node:crypto";
import { HealthCheckResponse } from "@workspace/api-zod";
import { pool } from "@workspace/db";

const router: IRouter = Router();

router.get("/healthz", (_req, res) => {
  const data = HealthCheckResponse.parse({ status: "ok" });
  res.json(data);
});

function databaseErrorReason(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String(error.code)
      : "";
  switch (code) {
    case "ENOTFOUND":
      return "dns_error";
    case "ECONNREFUSED":
      return "connection_refused";
    case "28P01":
    case "28000":
      return "auth_error";
    case "3D000":
      return "database_not_found";
    case "42P01":
      return "schema_missing";
    case "53300":
      return "too_many_connections";
    default:
      return "query_failed";
  }
}

function hostHash(): string | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  try {
    return createHash("sha256")
      .update(new URL(url).hostname)
      .digest("hex")
      .slice(0, 12);
  } catch {
    return null;
  }
}

router.get("/healthz/db", async (_req, res) => {
  try {
    await pool.query("select 1");
  } catch (error) {
    res.status(503).json({
      database: "unreachable",
      reason: databaseErrorReason(error),
      hostHash: hostHash(),
    });
    return;
  }

  try {
    const info = await pool.query<{ database: string; schema: string }>(
      "select current_database() as database, current_schema() as schema",
    );
    const schemas = await pool.query<{ schema: string; count: number }>(
      `select table_schema as schema, count(*)::int as count
       from information_schema.tables
       where table_schema not in ('pg_catalog', 'information_schema')
       group by table_schema
       order by table_schema`,
    );
    const hasContentTable = await pool.query<{ exists: boolean }>(
      "select exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'gekrafs_content_items') as exists",
    );
    res.json({
      database: "ok",
      databaseName: info.rows[0]?.database ?? null,
      schemaName: info.rows[0]?.schema ?? null,
      schemas: schemas.rows,
      contentTable: hasContentTable.rows[0]?.exists === true,
      hostHash: hostHash(),
    });
  } catch (error) {
    res.status(503).json({
      database: "ok",
      schema: "error",
      reason: databaseErrorReason(error),
      hostHash: hostHash(),
    });
  }
});

export default router;
