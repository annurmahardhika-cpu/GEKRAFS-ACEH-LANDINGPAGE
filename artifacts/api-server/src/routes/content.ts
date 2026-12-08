import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import { Router, type IRouter, type RequestHandler } from "express";
import {
  CreateAdminContentBody,
  CreateAdminContentResponse,
  DeleteAdminContentParams,
  GetAdminContentQueryParams,
  GetAdminContentResponse,
  GetAdminDashboardResponse,
  GetAdminContactSubmissionsResponse,
  GetPublicContentQueryParams,
  GetPublicContentResponse,
  SubmitContactBody,
  SubmitContactResponse,
  UpdateAdminContentBody,
  UpdateAdminContentParams,
  UpdateAdminContentResponse,
} from "@workspace/api-zod";
import { db, contentItemsTable, contactSubmissionsTable, auditEventsTable, galleryAlbumsTable, galleryMediaTable } from "@workspace/db";
import { requireAdmin, requireSuperAdmin, type AdminRole } from "../middlewares/requireAdmin";
import { mediaPreviewObjectPaths, previewSrcSet, storageObjectUrl } from "../lib/media";

const router: IRouter = Router();

const validate: RequestHandler = (req, res, next) => {
  const result =
    req.method === "GET"
      ? req.path === "/public/content"
        ? GetPublicContentQueryParams.safeParse(req.query)
        : GetAdminContentQueryParams.safeParse(req.query)
      : { success: true as const };

  if (!result.success) {
    res.status(400).json({ error: "Filter konten tidak valid." });
    return;
  }
  next();
};

router.get("/public/content", validate, async (req, res, next) => {
  try {
    const params = GetPublicContentQueryParams.parse(req.query);
    const conditions = [eq(contentItemsTable.status, "published")];
    if (params.type) conditions.push(eq(contentItemsTable.type, params.type));
    const rows = await db
      .select({
        item: contentItemsTable,
        coverObjectPath: galleryMediaTable.objectPath,
        coverPreviewObjectPath: galleryMediaTable.previewObjectPath,
        coverLargePreviewObjectPath: galleryMediaTable.largePreviewObjectPath,
      })
      .from(contentItemsTable)
      .leftJoin(
        galleryAlbumsTable,
        and(
          eq(galleryAlbumsTable.albumId, contentItemsTable.id),
          eq(contentItemsTable.type, "album"),
        ),
      )
      .leftJoin(
        galleryMediaTable,
        eq(galleryAlbumsTable.coverMediaId, galleryMediaTable.id),
      )
      .where(and(...conditions))
      .orderBy(desc(contentItemsTable.publishedAt), desc(contentItemsTable.updatedAt));
    res.json(
      GetPublicContentResponse.parse(
        rows.map(({ item, coverObjectPath, coverPreviewObjectPath, coverLargePreviewObjectPath }) => ({
          ...item,
          imageUrl: item.type === "album" && coverObjectPath
            ? storageObjectUrl(coverPreviewObjectPath || mediaPreviewObjectPaths(coverObjectPath).previewObjectPath)
            : item.imageUrl?.startsWith("/objects/")
              ? storageObjectUrl(item.imageUrl)
              : item.imageUrl,
          imageSrcSet:
            item.type === "album" && coverObjectPath
              ? previewSrcSet(
                  coverPreviewObjectPath || mediaPreviewObjectPaths(coverObjectPath).previewObjectPath,
                  coverLargePreviewObjectPath || mediaPreviewObjectPaths(coverObjectPath).largePreviewObjectPath,
                )
              : null,
        })),
      ),
    );
  } catch (error) {
    next(error);
  }
});

router.get("/admin/dashboard", requireAdmin, async (_req, res, next) => {
  try {
    const counts = await db
      .select({
        type: contentItemsTable.type,
        status: contentItemsTable.status,
        total: count(),
      })
      .from(contentItemsTable)
      .groupBy(contentItemsTable.type, contentItemsTable.status);
    const recent = await db
      .select()
      .from(contentItemsTable)
      .orderBy(desc(contentItemsTable.updatedAt))
      .limit(6);

    const totalFor = (type: string, status?: string) =>
      counts
        .filter((row) => row.type === type && (!status || row.status === status))
        .reduce((total, row) => total + Number(row.total), 0);

    res.json(
      GetAdminDashboardResponse.parse({
        articles: totalFor("article", "published"),
        activities: totalFor("activity", "published"),
        programs: totalFor("program", "published"),
        drafts: counts
          .filter((row) => row.status === "draft" || row.status === "review")
          .reduce((total, row) => total + Number(row.total), 0),
        recent,
        role: res.locals.adminRole,
      }),
    );
  } catch (error) {
    next(error);
  }
});

router.get("/admin/contact-submissions", requireAdmin, requireSuperAdmin, async (_req, res, next) => {
  try {
    const rows = await db
      .select()
      .from(contactSubmissionsTable)
      .orderBy(desc(contactSubmissionsTable.createdAt))
      .limit(25);
    res.json(GetAdminContactSubmissionsResponse.parse(rows));
  } catch (error) {
    next(error);
  }
});

router.get("/admin/content", requireAdmin, validate, async (req, res, next) => {
  try {
    const params = GetAdminContentQueryParams.parse(req.query);
    const conditions = [];
    if (params.type) conditions.push(eq(contentItemsTable.type, params.type));
    if (params.status) conditions.push(eq(contentItemsTable.status, params.status));
    if (params.search) {
      const match = `%${params.search}%`;
      conditions.push(
        or(ilike(contentItemsTable.title, match), ilike(contentItemsTable.slug, match))!,
      );
    }
    const rows = await db
      .select()
      .from(contentItemsTable)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(contentItemsTable.updatedAt));
    res.json(GetAdminContentResponse.parse(rows));
  } catch (error) {
    next(error);
  }
});

router.post("/admin/content", requireAdmin, async (req, res, next) => {
  try {
    const input = CreateAdminContentBody.parse(req.body);
    const role = res.locals.adminRole as AdminRole;
    if (role === "publisher") {
      res.status(403).json({ error: "Penerbit hanya dapat meninjau status publikasi." });
      return;
    }
    const [created] = await db.transaction(async (tx) => {
      const [content] = await tx
        .insert(contentItemsTable)
        .values({
          ...input,
          status: "draft",
          createdBy: String(res.locals.userId),
          updatedBy: String(res.locals.userId),
        })
        .returning();
      if (content.type === "album") {
        await tx
          .insert(galleryAlbumsTable)
          .values({ albumId: content.id, coverMediaId: null });
      }
      return [content];
    });
    res.status(201).json(CreateAdminContentResponse.parse(created));
  } catch (error) {
    next(error);
  }
});

router.patch("/admin/content/:id", requireAdmin, async (req, res, next) => {
  try {
    const { id } = UpdateAdminContentParams.parse(req.params);
    const updates = UpdateAdminContentBody.parse(req.body);
    const role = res.locals.adminRole as AdminRole;
    const keys = Object.keys(updates);
    const [current] = await db
      .select()
      .from(contentItemsTable)
      .where(eq(contentItemsTable.id, id));
    if (!current) {
      res.status(404).json({ error: "Konten tidak ditemukan." });
      return;
    }

    if (
      role === "publisher" &&
      (keys.some((key) => key !== "status") ||
        !["draft", "review", "published"].includes(updates.status ?? "") ||
        current.status === "archived")
    ) {
      res.status(403).json({ error: "Penerbit hanya dapat mengubah status publikasi." });
      return;
    }
    if (
      role === "editor" &&
      (current.status === "archived" ||
        updates.status === "published" ||
        updates.status === "archived" ||
        (current.status === "published" &&
          (keys.some((key) => key !== "status") || updates.status !== undefined) &&
          updates.status !== "review"))
    ) {
      res.status(403).json({
        error: "Editor hanya dapat menyunting konsep dan tinjauan. Konten terbit harus dikirim ke tinjauan.",
      });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(contentItemsTable)
        .where(eq(contentItemsTable.id, id));
      if (!current) return null;

      const [next] = await tx
        .update(contentItemsTable)
        .set({
          ...updates,
          updatedBy: String(res.locals.userId),
          updatedAt: new Date(),
          ...(updates.status === "published" ? { publishedAt: new Date() } : {}),
        })
        .where(eq(contentItemsTable.id, id))
        .returning();
      if (next && updates.status && current.status !== next.status) {
        await tx.insert(auditEventsTable).values({
          actorUserId: String(res.locals.userId),
          action: "content.status.change",
          targetType: "content",
          targetId: String(id),
          beforeState: { title: current.title, status: current.status },
          afterState: { title: next.title, status: next.status },
          outcome: "success",
          details: { type: next.type },
        });
      }
      return next ?? null;
    });
    if (!updated) {
      res.status(404).json({ error: "Konten tidak ditemukan." });
      return;
    }
    res.json(UpdateAdminContentResponse.parse(updated));
  } catch (error) {
    next(error);
  }
});

router.delete("/admin/content/:id", requireAdmin, async (req, res, next) => {
  try {
    const { id } = DeleteAdminContentParams.parse(req.params);
    const role = res.locals.adminRole as AdminRole;
    if (role !== "super_admin") {
      res.status(403).json({ error: "Hanya Super Admin yang dapat mengarsipkan konten." });
      return;
    }
    const archived = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(contentItemsTable)
        .where(eq(contentItemsTable.id, id));
      if (!current) return null;
      const [next] = await tx
        .update(contentItemsTable)
        .set({ status: "archived", updatedBy: String(res.locals.userId), updatedAt: new Date() })
        .where(eq(contentItemsTable.id, id))
        .returning({ id: contentItemsTable.id });
      if (next && current.status !== "archived") {
        await tx.insert(auditEventsTable).values({
          actorUserId: String(res.locals.userId),
          action: "content.status.change",
          targetType: "content",
          targetId: String(id),
          beforeState: { title: current.title, status: current.status },
          afterState: { title: current.title, status: "archived" },
          outcome: "success",
          details: { type: current.type },
        });
      }
      return next ?? null;
    });
    if (!archived) {
      res.status(404).json({ error: "Konten tidak ditemukan." });
      return;
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

const contactAttempts = new Map<string, { count: number; resetAt: number }>();
const contactRateLimit: RequestHandler = (req, res, next) => {
  const now = Date.now();
  const key = req.ip || "unknown";
  const attempt = contactAttempts.get(key);
  if (!attempt || attempt.resetAt <= now) {
    contactAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    next();
    return;
  }
  if (attempt.count >= 5) {
    res.status(429).json({ error: "Batas pengiriman tercapai. Coba lagi beberapa saat." });
    return;
  }
  attempt.count += 1;
  next();
};

router.post("/public/contact", contactRateLimit, async (req, res, next) => {
  try {
    const input = SubmitContactBody.parse(req.body);
    await db.insert(contactSubmissionsTable).values(input);
    res.status(201).json(SubmitContactResponse.parse({ ok: true }));
  } catch (error) {
    next(error);
  }
});

export default router;
