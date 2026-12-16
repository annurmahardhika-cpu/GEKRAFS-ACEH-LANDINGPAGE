import express, { type Express } from "express";
import cors from "cors";
import { pinoHttp } from "pino-http";
import { ZodError } from "zod/v4";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware";
import router from "./routes";
import { logger } from "./lib/logger";
import { ensureSchemaOnce } from "./lib/ensureSchema";

const app: Express = express();
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(cors({ credentials: true, origin: true }));
app.use(
  clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })),
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Make sure the database has its tables before handling application routes.
// This keeps deployments working even when the database was created fresh.
app.use("/api", async (req, _res, next) => {
  const path = req.path;
  if (
    path === "/healthz" ||
    path === "/healthz/db" ||
    path.startsWith("/__clerk")
  ) {
    next();
    return;
  }
  try {
    await ensureSchemaOnce();
    next();
  } catch (error) {
    next(error);
  }
});

app.use("/api", router);
app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (error instanceof ZodError) {
      res.status(400).json({ error: "Data yang dikirim tidak valid." });
      return;
    }
    const databaseCode =
      typeof error === "object" && error !== null && "code" in error
        ? error.code
        : undefined;
    if (databaseCode === "23505") {
      res.status(409).json({ error: "Tautan konten ini sudah digunakan." });
      return;
    }
    logger.error({ err: error }, "API request failed");
    res.status(500).json({ error: "Terjadi gangguan. Silakan coba kembali." });
  },
);

export default app;
