import { Router, type IRouter } from "express";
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

router.get("/healthz/db", async (_req, res) => {
  try {
    await pool.query("select 1");
  } catch (error) {
    res.status(503).json({
      database: "unreachable",
      reason: databaseErrorReason(error),
    });
    return;
  }

  try {
    await pool.query("select 1 from content_items limit 1");
    res.json({ database: "ok", schema: "ok" });
  } catch (error) {
    res.status(503).json({
      database: "ok",
      schema: "error",
      reason: databaseErrorReason(error),
    });
  }
});

export default router;
