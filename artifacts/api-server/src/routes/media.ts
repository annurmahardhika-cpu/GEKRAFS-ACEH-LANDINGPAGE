import {
  and,
  asc,
  desc,
  eq,
  ilike,
  or,
} from "drizzle-orm";
import { Router, type IRouter, type Request, type RequestHandler, type Response } from "express";
import {
  CreateAdminAlbumBody,
  CreateAdminMediaBody,
  CreateAdminAlbumResponse,
  CreateAdminMediaResponse,
  DeleteAdminMediaParams,
  GetAdminAlbumParams,
  GetAdminAlbumResponse,
  GetAdminAlbumsResponse,
  GetAdminMediaQueryParams,
  GetAdminMediaResponse,
  GetAdminMediaFileParams,
  GetPublicAlbumParams,
  GetPublicAlbumResponse,
  ReplaceAdminMediaFileBody,
  ReplaceAdminMediaFileParams,
  ReplaceAdminMediaFileResponse,
  UpdateAdminAlbumBody,
  UpdateAdminAlbumParams,
  UpdateAdminAlbumResponse,
  UpdateAdminAlbumPhotosBody,
  UpdateAdminAlbumPhotosParams,
  UpdateAdminAlbumPhotosResponse,
  UpdateAdminMediaBody,
  UpdateAdminMediaParams,
  UpdateAdminMediaResponse,
} from "@workspace/api-zod";
import {
  contentItemsTable,
  db,
  galleryAlbumPhotosTable,
  galleryAlbumsTable,
  galleryMediaTable,
} from "@workspace/db";
import { adminMediaFileUrl, adminMediaPreviewUrl, deleteStoredObject, generateMediaPreviews, InvalidMediaFileError, mediaPreviewObjectPaths, previewSrcSet, storageObjectUrl, validateUploadedImage, verifyAdminMediaAccess } from "../lib/media";
import { canManageMedia, isPublishedAlbum } from "../lib/mediaAccess";
import { ObjectStorageService, ObjectNotFoundError } from "../lib/objectStorage";
import { requireAdmin } from "../middlewares/requireAdmin";

const router: IRouter = Router();
const objectStorage = new ObjectStorageService();

const requireMediaEditor = (_req: Request, res: Response, next: () => void) => {
  if (!canManageMedia(res.locals.adminRole)) {
    res.status(403).json({ error: "Hanya Editor dan Super Admin yang dapat mengelola foto." });
    return;
  }
  next();
};

// <img> tags cannot attach an Authorization header, so admin media URLs
// carry an HMAC signature. Requests without a valid signature still go
// through the normal Clerk admin authentication.
const allowSignedMediaOrAdmin = (kind: "file" | "preview"): RequestHandler => {
  return (req, res, next) => {
    const mediaId = Number(req.params.id);
    if (Number.isInteger(mediaId) && verifyAdminMediaAccess(kind, mediaId, req.query.s)) {
      next();
      return;
    }
    requireAdmin(req, res, next);
  };
};

function toAdminMedia(media: typeof galleryMediaTable.$inferSelect) {
  return {
    ...media,
    imageUrl: adminMediaFileUrl(media.id),
    previewUrl: adminMediaPreviewUrl(media.id, 480),
    largePreviewUrl: adminMediaPreviewUrl(media.id, 1280),
  };
}

async function loadAdminAlbum(albumId: number) {
  const [album] = await db
    .select()
    .from(contentItemsTable)
    .where(and(eq(contentItemsTable.id, albumId), eq(contentItemsTable.type, "album")))
    .limit(1);
  if (!album) return null;

  const [settings] = await db
    .select()
    .from(galleryAlbumsTable)
    .where(eq(galleryAlbumsTable.albumId, albumId))
    .limit(1);
  const photos = await db
    .select({ media: galleryMediaTable, sortOrder: galleryAlbumPhotosTable.sortOrder })
    .from(galleryAlbumPhotosTable)
    .innerJoin(galleryMediaTable, eq(galleryAlbumPhotosTable.mediaId, galleryMediaTable.id))
    .where(eq(galleryAlbumPhotosTable.albumId, albumId))
    .orderBy(asc(galleryAlbumPhotosTable.sortOrder), asc(galleryAlbumPhotosTable.id));
  return {
    id: album.id,
    title: album.title,
    slug: album.slug,
    excerpt: album.excerpt,
    body: album.body,
    category: album.category,
    status: album.status,
    coverMediaId: settings?.coverMediaId ?? null,
    coverImageUrl: settings?.coverMediaId
      ? adminMediaPreviewUrl(settings.coverMediaId, 480)
      : null,
    coverImageSrcSet: settings?.coverMediaId
      ? `${adminMediaPreviewUrl(settings.coverMediaId, 480)} 480w, ${adminMediaPreviewUrl(settings.coverMediaId, 1280)} 1280w`
      : null,
    photoCount: photos.length,
    photos: photos.map(({ media, sortOrder }) => ({
      media: toAdminMedia(media),
      sortOrder,
    })),
    createdAt: album.createdAt,
    updatedAt: album.updatedAt,
  };
}

async function sendStoredFile(
  objectPath: string,
  res: Response,
  cacheControl: string,
): Promise<boolean> {
  try {
    const file = await objectStorage.getObjectEntityFile(objectPath);
    const response = await objectStorage.downloadObject(file, 60);
    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));
    res.setHeader("Cache-Control", cacheControl);
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (response.body) {
      const { Readable } = await import("node:stream");
      Readable.fromWeb(response.body as ReadableStream<Uint8Array>).pipe(res);
    } else {
      res.end();
    }
    return true;
  } catch (error) {
    if (error instanceof ObjectNotFoundError) return false;
    throw error;
  }
}

router.get("/admin/media", requireAdmin, async (req, res): Promise<void> => {
  const parsed = GetAdminMediaQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Kata pencarian media tidak valid." });
    return;
  }
  const conditions = [];
  if (parsed.data.search) {
    const match = `%${parsed.data.search}%`;
    conditions.push(
      or(
        ilike(galleryMediaTable.originalName, match),
        ilike(galleryMediaTable.altText, match),
        ilike(galleryMediaTable.caption, match),
      )!,
    );
  }
  const media = await db
    .select()
    .from(galleryMediaTable)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(galleryMediaTable.createdAt))
    .limit(300);
  res.json(GetAdminMediaResponse.parse({ items: media.map(toAdminMedia) }));
});

router.post(
  "/admin/media",
  requireAdmin,
  requireMediaEditor,
  async (req, res): Promise<void> => {
    const parsed = CreateAdminMediaBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Data foto tidak valid." });
      return;
    }
    const input = parsed.data;
    let fileChecked = false;
    let previewPaths: Awaited<ReturnType<typeof generateMediaPreviews>> | undefined;
    try {
      await validateUploadedImage({
        objectPath: input.objectPath,
        originalName: input.originalName,
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
      });
      fileChecked = true;
      previewPaths = await generateMediaPreviews(input.objectPath);
      const [media] = await db
        .insert(galleryMediaTable)
        .values({
          objectPath: input.objectPath,
          ...previewPaths,
          originalName: input.originalName.trim(),
          contentType: input.contentType,
          sizeBytes: input.sizeBytes,
          altText: input.altText ?? "",
          caption: input.caption ?? null,
          createdBy: String(res.locals.userId),
        })
        .returning();
      res.status(201).json(CreateAdminMediaResponse.parse(toAdminMedia(media)));
    } catch (error) {
      if (error instanceof InvalidMediaFileError) {
        await deleteStoredObject(input.objectPath).catch(() => undefined);
        res.status(400).json({ error: error.message });
        return;
      }
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
        res.status(409).json({ error: "Berkas ini sudah terdaftar di pustaka media." });
        return;
      }
      if (fileChecked) await deleteStoredObject(input.objectPath).catch(() => undefined);
      req.log.error({ err: error }, "Failed to register gallery media");
      res.status(500).json({ error: "Foto belum dapat disimpan ke pustaka media." });
    }
  },
);

router.patch(
  "/admin/media/:id",
  requireAdmin,
  requireMediaEditor,
  async (req, res): Promise<void> => {
    const params = UpdateAdminMediaParams.safeParse(req.params);
    const parsed = UpdateAdminMediaBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Teks foto tidak valid." });
      return;
    }
    const [current] = await db
      .select()
      .from(galleryMediaTable)
      .where(eq(galleryMediaTable.id, params.data.id))
      .limit(1);
    if (!current) {
      res.status(404).json({ error: "Foto tidak ditemukan." });
      return;
    }
    const [updated] = await db
      .update(galleryMediaTable)
      .set({
        ...(parsed.data.altText !== undefined ? { altText: parsed.data.altText } : {}),
        ...(parsed.data.caption !== undefined ? { caption: parsed.data.caption } : {}),
        updatedAt: new Date(),
      })
      .where(eq(galleryMediaTable.id, current.id))
      .returning();
    res.json(UpdateAdminMediaResponse.parse(toAdminMedia(updated)));
  },
);

router.put(
  "/admin/media/:id/file-replacement",
  requireAdmin,
  requireMediaEditor,
  async (req, res): Promise<void> => {
    const params = ReplaceAdminMediaFileParams.safeParse(req.params);
    const parsed = ReplaceAdminMediaFileBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Berkas pengganti tidak valid." });
      return;
    }
    const [current] = await db
      .select()
      .from(galleryMediaTable)
      .where(eq(galleryMediaTable.id, params.data.id))
      .limit(1);
    if (!current) {
      res.status(404).json({ error: "Foto tidak ditemukan." });
      return;
    }
    if (parsed.data.objectPath === current.objectPath) {
      res.status(409).json({ error: "Pilih berkas unggahan baru untuk mengganti foto." });
      return;
    }

    try {
      await validateUploadedImage(parsed.data);
      const previewPaths = await generateMediaPreviews(parsed.data.objectPath);
      const [updated] = await db
        .update(galleryMediaTable)
        .set({
          objectPath: parsed.data.objectPath,
          ...previewPaths,
          originalName: parsed.data.originalName.trim(),
          contentType: parsed.data.contentType,
          sizeBytes: parsed.data.sizeBytes,
          updatedAt: new Date(),
        })
        .where(eq(galleryMediaTable.id, current.id))
        .returning();
      await deleteStoredObject(current.objectPath).catch((error) => {
        req.log.warn({ err: error, mediaId: current.id }, "Old gallery image could not be removed");
      });
      res.json(ReplaceAdminMediaFileResponse.parse(toAdminMedia(updated)));
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
        res.status(409).json({ error: "Berkas pengganti sudah dipakai media lain." });
        return;
      }
      await deleteStoredObject(parsed.data.objectPath).catch(() => undefined);
      if (error instanceof InvalidMediaFileError) {
        res.status(400).json({ error: error.message });
        return;
      }
      req.log.error({ err: error, mediaId: current.id }, "Gallery image replacement failed");
      res.status(500).json({ error: "Foto belum berhasil diganti." });
    }
  },
);

router.delete(
  "/admin/media/:id",
  requireAdmin,
  requireMediaEditor,
  async (req, res): Promise<void> => {
    const params = DeleteAdminMediaParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "ID media tidak valid." });
      return;
    }
    const [current] = await db
      .select()
      .from(galleryMediaTable)
      .where(eq(galleryMediaTable.id, params.data.id))
      .limit(1);
    if (!current) {
      res.status(404).json({ error: "Foto tidak ditemukan." });
      return;
    }
    const [photoUse] = await db
      .select({ id: galleryAlbumPhotosTable.id })
      .from(galleryAlbumPhotosTable)
      .where(eq(galleryAlbumPhotosTable.mediaId, current.id))
      .limit(1);
    const [coverUse] = await db
      .select({ albumId: galleryAlbumsTable.albumId })
      .from(galleryAlbumsTable)
      .where(eq(galleryAlbumsTable.coverMediaId, current.id))
      .limit(1);
    if (photoUse || coverUse) {
      res.status(409).json({ error: "Keluarkan foto dari semua album sebelum menghapusnya." });
      return;
    }
    await db.delete(galleryMediaTable).where(eq(galleryMediaTable.id, current.id));
    await deleteStoredObject(current.objectPath).catch((error) => {
      req.log.warn({ err: error, mediaId: current.id }, "Deleted media object could not be removed");
    });
    res.status(204).end();
  },
);

router.get(
  "/admin/media/:id/file",
  allowSignedMediaOrAdmin("file"),
  async (req, res): Promise<void> => {
    const params = GetAdminMediaFileParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).end();
      return;
    }
    const [media] = await db
      .select()
      .from(galleryMediaTable)
      .where(eq(galleryMediaTable.id, params.data.id))
      .limit(1);
    if (!media || !(await sendStoredFile(media.objectPath, res, "private, no-store"))) {
      res.status(404).json({ error: "Foto tidak ditemukan." });
      return;
    }
  },
);

router.get(
  "/admin/media/:id/preview/:width",
  allowSignedMediaOrAdmin("preview"),
  async (req, res): Promise<void> => {
    const params = GetAdminMediaFileParams.safeParse(req.params);
    const width = req.params.width;
    if (!params.success || (width !== "480" && width !== "1280")) {
      res.status(400).end();
      return;
    }
    const [media] = await db
      .select()
      .from(galleryMediaTable)
      .where(eq(galleryMediaTable.id, params.data.id))
      .limit(1);
    if (media && (!media.previewObjectPath || !media.largePreviewObjectPath)) {
      const previewPaths = await generateMediaPreviews(media.objectPath);
      await db.update(galleryMediaTable)
        .set(previewPaths)
        .where(eq(galleryMediaTable.id, media.id));
      media.previewObjectPath = previewPaths.previewObjectPath;
      media.largePreviewObjectPath = previewPaths.largePreviewObjectPath;
    }
    const fallbackPaths = media ? mediaPreviewObjectPaths(media.objectPath) : null;
    const objectPath = width === "480"
      ? media?.previewObjectPath || fallbackPaths?.previewObjectPath
      : media?.largePreviewObjectPath || fallbackPaths?.largePreviewObjectPath;
    if (!objectPath || !(await sendStoredFile(objectPath, res, "private, max-age=3600"))) {
      res.status(404).json({ error: "Foto tidak ditemukan." });
    }
  },
);

router.get("/admin/albums", requireAdmin, async (_req, res): Promise<void> => {
  const albums = await db
    .select({ id: contentItemsTable.id })
    .from(contentItemsTable)
    .where(eq(contentItemsTable.type, "album"))
    .orderBy(desc(contentItemsTable.updatedAt));
  const loaded = await Promise.all(albums.map(({ id }) => loadAdminAlbum(id)));
  res.json(GetAdminAlbumsResponse.parse({ albums: loaded.filter(Boolean) }));
});

router.post(
  "/admin/albums",
  requireAdmin,
  requireMediaEditor,
  async (req, res): Promise<void> => {
    const parsed = CreateAdminAlbumBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Informasi album tidak valid." });
      return;
    }
    const userId = String(res.locals.userId);
    try {
      const albumId = await db.transaction(async (tx) => {
        const [album] = await tx
          .insert(contentItemsTable)
          .values({
            type: "album",
            ...parsed.data,
            excerpt: parsed.data.excerpt ?? null,
            body: parsed.data.body ?? null,
            category: parsed.data.category ?? null,
            status: "draft",
            createdBy: userId,
            updatedBy: userId,
          })
          .returning({ id: contentItemsTable.id });
        await tx.insert(galleryAlbumsTable).values({ albumId: album.id, coverMediaId: null });
        return album.id;
      });
      const result = await loadAdminAlbum(albumId);
      res.status(201).json(CreateAdminAlbumResponse.parse(result));
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
        res.status(409).json({ error: "Slug album sudah digunakan." });
        return;
      }
      req.log.error({ err: error }, "Gallery album creation failed");
      res.status(500).json({ error: "Album belum berhasil dibuat." });
    }
  },
);

router.get(
  "/admin/albums/:id",
  requireAdmin,
  async (req, res): Promise<void> => {
    const params = GetAdminAlbumParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "ID album tidak valid." });
      return;
    }
    const album = await loadAdminAlbum(params.data.id);
    if (!album) {
      res.status(404).json({ error: "Album tidak ditemukan." });
      return;
    }
    res.json(GetAdminAlbumResponse.parse(album));
  },
);

router.patch(
  "/admin/albums/:id",
  requireAdmin,
  requireMediaEditor,
  async (req, res): Promise<void> => {
    const params = UpdateAdminAlbumParams.safeParse(req.params);
    const parsed = UpdateAdminAlbumBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Informasi album tidak valid." });
      return;
    }
    const [updated] = await db
      .update(contentItemsTable)
      .set({
        ...parsed.data,
        updatedBy: String(res.locals.userId),
        updatedAt: new Date(),
      })
      .where(and(eq(contentItemsTable.id, params.data.id), eq(contentItemsTable.type, "album")))
      .returning({ id: contentItemsTable.id });
    if (!updated) {
      res.status(404).json({ error: "Album tidak ditemukan." });
      return;
    }
    const album = await loadAdminAlbum(updated.id);
    res.json(UpdateAdminAlbumResponse.parse(album));
  },
);

router.put(
  "/admin/albums/:id/photos",
  requireAdmin,
  requireMediaEditor,
  async (req, res): Promise<void> => {
    const params = UpdateAdminAlbumPhotosParams.safeParse(req.params);
    const parsed = UpdateAdminAlbumPhotosBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Susunan foto album tidak valid." });
      return;
    }
    const { mediaIds, coverMediaId } = parsed.data;
    if ((mediaIds.length === 0 && coverMediaId !== null) || (mediaIds.length > 0 && !mediaIds.includes(coverMediaId ?? -1))) {
      res.status(400).json({ error: "Pilih salah satu foto di album sebagai sampul." });
      return;
    }
    const [album] = await db
      .select({ id: contentItemsTable.id })
      .from(contentItemsTable)
      .where(and(eq(contentItemsTable.id, params.data.id), eq(contentItemsTable.type, "album")))
      .limit(1);
    if (!album) {
      res.status(404).json({ error: "Album tidak ditemukan." });
      return;
    }
    const media = mediaIds.length
      ? await db.select({ id: galleryMediaTable.id }).from(galleryMediaTable).where(
          mediaIds.length === 1
            ? eq(galleryMediaTable.id, mediaIds[0])
            : or(...mediaIds.map((id) => eq(galleryMediaTable.id, id)))!,
        )
      : [];
    if (media.length !== mediaIds.length) {
      res.status(404).json({ error: "Satu atau beberapa foto tidak ditemukan." });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.delete(galleryAlbumPhotosTable).where(eq(galleryAlbumPhotosTable.albumId, album.id));
      if (mediaIds.length > 0) {
        await tx.insert(galleryAlbumPhotosTable).values(
          mediaIds.map((mediaId, sortOrder) => ({ albumId: album.id, mediaId, sortOrder })),
        );
      }
      await tx
        .insert(galleryAlbumsTable)
        .values({ albumId: album.id, coverMediaId })
        .onConflictDoUpdate({
          target: galleryAlbumsTable.albumId,
          set: { coverMediaId, updatedAt: new Date() },
        });
    });
    const result = await loadAdminAlbum(album.id);
    res.json(UpdateAdminAlbumPhotosResponse.parse(result));
  },
);

router.get(
  "/public/albums/:slug",
  async (req, res): Promise<void> => {
    const params = GetPublicAlbumParams.safeParse(req.params);
    if (!params.success) {
      res.status(404).json({ error: "Album tidak ditemukan." });
      return;
    }
    const [album] = await db
      .select()
      .from(contentItemsTable)
      .where(
        and(
          eq(contentItemsTable.type, "album"),
          eq(contentItemsTable.slug, params.data.slug),
        ),
      )
      .limit(1);
    if (!album || !isPublishedAlbum(album.type, album.status)) {
      res.status(404).json({ error: "Album tidak ditemukan." });
      return;
    }
    const [settings] = await db
      .select()
      .from(galleryAlbumsTable)
      .where(eq(galleryAlbumsTable.albumId, album.id))
      .limit(1);
    const photos = await db
      .select({
        id: galleryMediaTable.id,
        objectPath: galleryMediaTable.objectPath,
        previewObjectPath: galleryMediaTable.previewObjectPath,
        largePreviewObjectPath: galleryMediaTable.largePreviewObjectPath,
        altText: galleryMediaTable.altText,
        caption: galleryMediaTable.caption,
      })
      .from(galleryAlbumPhotosTable)
      .innerJoin(galleryMediaTable, eq(galleryAlbumPhotosTable.mediaId, galleryMediaTable.id))
      .where(eq(galleryAlbumPhotosTable.albumId, album.id))
      .orderBy(asc(galleryAlbumPhotosTable.sortOrder), asc(galleryAlbumPhotosTable.id));
    const coverPhoto = settings?.coverMediaId
      ? photos.find((photo) => photo.id === settings.coverMediaId)
      : undefined;
    const response = {
      album: {
        ...album,
        imageUrl: coverPhoto
          ? storageObjectUrl(coverPhoto.previewObjectPath || mediaPreviewObjectPaths(coverPhoto.objectPath).previewObjectPath)
          : null,
        imageSrcSet: coverPhoto
          ? previewSrcSet(
              coverPhoto.previewObjectPath || mediaPreviewObjectPaths(coverPhoto.objectPath).previewObjectPath,
              coverPhoto.largePreviewObjectPath || mediaPreviewObjectPaths(coverPhoto.objectPath).largePreviewObjectPath,
            )
          : null,
      },
      photos: photos.map((photo) => ({
        id: photo.id,
        imageUrl: storageObjectUrl(photo.previewObjectPath || mediaPreviewObjectPaths(photo.objectPath).previewObjectPath),
        imageSrcSet: previewSrcSet(
          photo.previewObjectPath || mediaPreviewObjectPaths(photo.objectPath).previewObjectPath,
          photo.largePreviewObjectPath || mediaPreviewObjectPaths(photo.objectPath).largePreviewObjectPath,
        ),
        altText: photo.altText,
        caption: photo.caption,
      })),
    };
    res.json(GetPublicAlbumResponse.parse(response));
  },
);

export default router;
