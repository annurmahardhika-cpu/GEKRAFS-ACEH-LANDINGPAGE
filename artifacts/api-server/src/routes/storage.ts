import { Readable } from 'stream';
import {
  RequestUploadUrlBody,
  RequestUploadUrlResponse,
} from '@workspace/api-zod';
import { Router, type IRouter, type Request, type Response } from 'express';
import { and, eq, inArray, or } from 'drizzle-orm';
import {
  contentItemsTable,
  db,
  galleryAlbumPhotosTable,
  galleryMediaTable,
  leadershipMembersTable,
  leadershipTermsTable,
} from '@workspace/db';

import {
  ObjectNotFoundError,
  ObjectStorageService,
} from '../lib/objectStorage';
import {
  canManageMedia,
  isMediaPubliclyLinked,
  PUBLIC_MEDIA_CACHE_CONTROL,
} from '../lib/mediaAccess';
import { requireAdmin } from '../middlewares/requireAdmin';
import { generateMediaPreviews, isGeneratedUploadPath } from '../lib/media';

const router: IRouter = Router();
const objectStorageService = new ObjectStorageService();

async function isPubliclyReferenced(objectPath: string): Promise<boolean> {
  const [contentImage] = await db
    .select({ id: contentItemsTable.id })
    .from(contentItemsTable)
    .where(and(
      eq(contentItemsTable.imageUrl, objectPath),
      eq(contentItemsTable.status, 'published'),
    ))
    .limit(1);
  if (contentImage) return true;

  const [leadershipImage] = await db
    .select({ id: leadershipMembersTable.id })
    .from(leadershipMembersTable)
    .innerJoin(
      leadershipTermsTable,
      eq(leadershipMembersTable.termId, leadershipTermsTable.id),
    )
    .where(and(
      eq(leadershipMembersTable.photoUrl, objectPath),
      inArray(leadershipMembersTable.status, ['published', 'archived']),
      inArray(leadershipTermsTable.status, ['published', 'archived']),
      or(
        eq(leadershipMembersTable.status, 'published'),
        eq(leadershipTermsTable.status, 'archived'),
      ),
    ))
    .limit(1);
  return Boolean(leadershipImage);
}

/**
 * POST /storage/uploads/request-url
 *
 * Request a presigned URL for file upload.
 * The client sends JSON metadata (name, size, contentType) — NOT the file.
 * Then uploads the file directly to the returned presigned URL.
 * Requires auth middleware so public callers cannot mint write-capable URLs.
 */
router.post(
  '/storage/uploads/request-url',
  requireAdmin,
  async (req: Request, res: Response): Promise<void> => {
    if (!canManageMedia(res.locals.adminRole)) {
      res.status(403).json({ error: 'Peran ini tidak dapat mengunggah media.' });
      return;
    }

    const parsed = RequestUploadUrlBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Jenis atau ukuran foto tidak valid.' });
      return;
    }

    try {
      const { name, size, contentType } = parsed.data;
      if (
        !name.trim() ||
        size < 1 ||
        size > 10 * 1024 * 1024 ||
        !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(contentType)
      ) {
        res.status(400).json({ error: 'Foto harus JPG, PNG, WebP, atau GIF maksimal 10 MB.' });
        return;
      }

      const uploadURL = await objectStorageService.getObjectEntityUploadURL();
      const objectPath =
        objectStorageService.normalizeObjectEntityPath(uploadURL);

      res.json(
        RequestUploadUrlResponse.parse({
          uploadURL,
          objectPath,
          metadata: { name, size, contentType },
        }),
      );
    } catch (error) {
      req.log.error({ err: error }, 'Error generating upload URL');
      res.status(500).json({ error: 'URL unggah belum dapat dibuat.' });
    }
  },
);

/**
 * GET /storage/public-objects/*
 *
 * Serve public assets from PUBLIC_OBJECT_SEARCH_PATHS.
 * These are unconditionally public — no authentication or ACL checks.
 * IMPORTANT: Always provide this endpoint when object storage is set up.
 */
router.get(
  '/storage/public-objects/*filePath',
  async (req: Request, res: Response) => {
    try {
      const raw = req.params.filePath;
      const filePath = Array.isArray(raw) ? raw.join('/') : raw;
      const file = await objectStorageService.searchPublicObject(filePath);
      if (!file) {
        res.status(404).json({ error: 'File not found' });
        return;
      }

      const response = await objectStorageService.downloadObject(file);

      res.status(response.status);
      response.headers.forEach((value, key) => res.setHeader(key, value));

      if (response.body) {
        const nodeStream = Readable.fromWeb(
          response.body as ReadableStream<Uint8Array>,
        );
        nodeStream.pipe(res);
      } else {
        res.end();
      }
    } catch (error) {
      req.log.error({ err: error }, 'Error serving public object');
      res.status(500).json({ error: 'Failed to serve public object' });
    }
  },
);

/**
 * GET /storage/objects/*
 *
 * Serve object entities from PRIVATE_OBJECT_DIR.
 * These are served from a separate path from /public-objects and can optionally
 * be protected with authentication or ACL checks based on the use case.
 */
router.get('/storage/objects/*path', async (req: Request, res: Response) => {
  try {
    const raw = req.params.path;
    const wildcardPath = Array.isArray(raw) ? raw.join('/') : raw;
    const objectPath = `/objects/${wildcardPath}`;
    let [media] = await db
      .select({
        id: galleryMediaTable.id,
        objectPath: galleryMediaTable.objectPath,
        previewObjectPath: galleryMediaTable.previewObjectPath,
        largePreviewObjectPath: galleryMediaTable.largePreviewObjectPath,
      })
      .from(galleryMediaTable)
      .where(or(
        eq(galleryMediaTable.objectPath, objectPath),
        eq(galleryMediaTable.previewObjectPath, objectPath),
        eq(galleryMediaTable.largePreviewObjectPath, objectPath),
      ))
      .limit(1);
    if (!media && /-preview-(480|1280)\.webp$/i.test(objectPath)) {
      const originalPath = objectPath.replace(/-preview-(480|1280)\.webp$/i, '');
      [media] = await db
        .select({
          id: galleryMediaTable.id,
          objectPath: galleryMediaTable.objectPath,
          previewObjectPath: galleryMediaTable.previewObjectPath,
          largePreviewObjectPath: galleryMediaTable.largePreviewObjectPath,
        })
        .from(galleryMediaTable)
        .where(eq(galleryMediaTable.objectPath, originalPath))
        .limit(1);
    }
    let publiclyLinked = false;
    if (media) {
      const albumLinks = await db
        .select({
          type: contentItemsTable.type,
          status: contentItemsTable.status,
        })
        .from(galleryAlbumPhotosTable)
        .innerJoin(
          contentItemsTable,
          eq(galleryAlbumPhotosTable.albumId, contentItemsTable.id),
        )
        .where(eq(galleryAlbumPhotosTable.mediaId, media.id));
      publiclyLinked = isMediaPubliclyLinked(albumLinks)
        || await isPubliclyReferenced(media.objectPath);
    } else if (isGeneratedUploadPath(objectPath)) {
      publiclyLinked = await isPubliclyReferenced(objectPath);
    }
    if (!publiclyLinked) {
      res.status(404).json({ error: 'Foto belum diterbitkan.' });
      return;
    }
    if (media && (!media.previewObjectPath || !media.largePreviewObjectPath)) {
      const previewPaths = await generateMediaPreviews(media.objectPath);
      await db.update(galleryMediaTable)
        .set(previewPaths)
        .where(eq(galleryMediaTable.id, media.id));
    }
    const objectFile = await objectStorageService.getObjectEntityFile(objectPath);

    const response = await objectStorageService.downloadObject(objectFile);

    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));
    res.setHeader('Cache-Control', PUBLIC_MEDIA_CACHE_CONTROL);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (response.body) {
      const nodeStream = Readable.fromWeb(
        response.body as ReadableStream<Uint8Array>,
      );
      nodeStream.pipe(res);
    } else {
      res.end();
    }
  } catch (error) {
    if (error instanceof ObjectNotFoundError) {
      req.log.warn({ err: error }, 'Object not found');
      res.status(404).json({ error: 'Object not found' });
      return;
    }
    req.log.error({ err: error }, 'Error serving object');
    res.status(500).json({ error: 'Failed to serve object' });
  }
});

export default router;
