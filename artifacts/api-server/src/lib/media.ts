import { createHmac, timingSafeEqual } from "node:crypto";
import { ObjectStorageService, ObjectNotFoundError } from "./objectStorage";
import sharp from "sharp";

export const MAX_MEDIA_BYTES = 10 * 1024 * 1024;
// Vercel serverless functions cap request bodies at 4.5 MB. The browser
// compresses photos before uploading, and this limit leaves a safe margin.
export const MAX_UPLOAD_REQUEST_BYTES = 4 * 1024 * 1024;
export const SUPPORTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

const storage = new ObjectStorageService();

export class InvalidMediaFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidMediaFileError";
  }
}

export function storageObjectUrl(objectPath: string): string {
  return `/api/storage${objectPath}`;
}

function mediaSigningKey(): string {
  return (
    process.env.MEDIA_URL_SECRET ||
    process.env.CLERK_SECRET_KEY ||
    process.env.DATABASE_URL ||
    "gekrafs-aceh-media"
  );
}

function signAdminMedia(kind: "file" | "preview", mediaId: number): string {
  return createHmac("sha256", mediaSigningKey())
    .update(`${kind}:${mediaId}`)
    .digest("hex")
    .slice(0, 32);
}

export function verifyAdminMediaAccess(
  kind: "file" | "preview",
  mediaId: number,
  signature: unknown,
): boolean {
  if (typeof signature !== "string") return false;
  const expected = signAdminMedia(kind, mediaId);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  return (
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer)
  );
}

export function adminMediaFileUrl(mediaId: number): string {
  return `/api/admin/media/${mediaId}/file?s=${signAdminMedia("file", mediaId)}`;
}

export function adminMediaPreviewUrl(mediaId: number, width: 480 | 1280): string {
  return `/api/admin/media/${mediaId}/preview/${width}?s=${signAdminMedia("preview", mediaId)}`;
}

const UPLOAD_URL_TTL_MS = 60 * 60 * 1000;

function signUploadTarget(objectId: string, expiresAt: number): string {
  return createHmac("sha256", mediaSigningKey())
    .update(`upload:${objectId}:${expiresAt}`)
    .digest("hex")
    .slice(0, 32);
}

export function verifyUploadTarget(
  objectId: string,
  expires: unknown,
  signature: unknown,
): boolean {
  if (typeof expires !== "string" || typeof signature !== "string") return false;
  const expiresAt = Number(expires);
  if (!Number.isSafeInteger(expiresAt) || expiresAt < Date.now()) return false;
  const expected = signUploadTarget(objectId, expiresAt);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  return (
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer)
  );
}

/**
 * Builds the self-authorizing upload path returned by request-url. The HMAC
 * lets the browser PUT the file bytes without depending on cookies or an
 * Authorization header reaching the upload endpoint (for example behind a
 * cross-domain rewrite), while still only being minted for admins.
 */
export function signedUploadPath(objectId: string): string {
  const expiresAt = Date.now() + UPLOAD_URL_TTL_MS;
  return `/api/storage/uploads/direct/${objectId}?e=${expiresAt}&s=${signUploadTarget(objectId, expiresAt)}`;
}

export function previewSrcSet(previewPath: string | null, largePreviewPath: string | null): string {
  if (!previewPath || !largePreviewPath) return "";
  return `${storageObjectUrl(previewPath)} 480w, ${storageObjectUrl(largePreviewPath)} 1280w`;
}

export function mediaPreviewObjectPaths(objectPath: string): {
  previewObjectPath: string;
  largePreviewObjectPath: string;
} {
  return {
    previewObjectPath: `${objectPath}-preview-480.webp`,
    largePreviewObjectPath: `${objectPath}-preview-1280.webp`,
  };
}

type MediaPreviewPaths = {
  previewObjectPath: string;
  largePreviewObjectPath: string;
};

const previewGenerations = new Map<string, Promise<MediaPreviewPaths>>();

export function generateMediaPreviews(objectPath: string): Promise<MediaPreviewPaths> {
  const inFlight = previewGenerations.get(objectPath);
  if (inFlight) return inFlight;

  const generation = createMediaPreviews(objectPath).finally(() => {
    if (previewGenerations.get(objectPath) === generation) {
      previewGenerations.delete(objectPath);
    }
  });
  previewGenerations.set(objectPath, generation);
  return generation;
}

async function createMediaPreviews(objectPath: string): Promise<MediaPreviewPaths> {
  const source = await storage.getObjectEntityFile(objectPath);
  const [original] = await source.download();
  const { previewObjectPath, largePreviewObjectPath } = mediaPreviewObjectPaths(objectPath);

  try {
    const [preview, largePreview] = await Promise.all([
      sharp(original, { animated: true, limitInputPixels: 100_000_000 })
        .resize({ width: 480, withoutEnlargement: true })
        .webp({ quality: 78, effort: 4 })
        .toBuffer(),
      sharp(original, { animated: true, limitInputPixels: 100_000_000 })
        .resize({ width: 1280, withoutEnlargement: true })
        .webp({ quality: 82, effort: 4 })
        .toBuffer(),
    ]);
    await Promise.all([
      storage.saveObjectEntityFile(previewObjectPath, preview, "image/webp"),
      storage.saveObjectEntityFile(largePreviewObjectPath, largePreview, "image/webp"),
    ]);
    return { previewObjectPath, largePreviewObjectPath };
  } catch (error) {
    await Promise.all([
      storage.deleteObjectEntityFile(previewObjectPath).catch(() => undefined),
      storage.deleteObjectEntityFile(largePreviewObjectPath).catch(() => undefined),
    ]);
    throw error;
  }
}

export function isGeneratedUploadPath(objectPath: string): boolean {
  return /^\/objects\/uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    objectPath,
  );
}

export function detectImageType(bytes: Buffer): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  if (
    bytes.length >= 6 &&
    ["GIF87a", "GIF89a"].includes(bytes.toString("ascii", 0, 6))
  ) {
    return "image/gif";
  }
  return null;
}

export async function validateUploadedImage(input: {
  objectPath: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
}) {
  if (
    !isGeneratedUploadPath(input.objectPath) ||
    !input.originalName.trim() ||
    input.originalName.length > 255 ||
    !SUPPORTED_IMAGE_TYPES.includes(input.contentType as (typeof SUPPORTED_IMAGE_TYPES)[number]) ||
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes < 1 ||
    input.sizeBytes > MAX_MEDIA_BYTES
  ) {
    throw new InvalidMediaFileError("Pilih foto JPG, PNG, WebP, atau GIF maksimal 10 MB.");
  }

  let file;
  try {
    file = await storage.getObjectEntityFile(input.objectPath);
  } catch (error) {
    if (error instanceof ObjectNotFoundError) {
      throw new InvalidMediaFileError("Berkas unggahan tidak ditemukan.");
    }
    throw error;
  }

  const [metadata] = await file.getMetadata();
  const storedSize = Number(metadata.size ?? 0);
  const storedType = String(metadata.contentType ?? "");
  if (
    storedSize !== input.sizeBytes ||
    storedSize < 1 ||
    storedSize > MAX_MEDIA_BYTES ||
    storedType !== input.contentType
  ) {
    await file.delete({ ignoreNotFound: true }).catch(() => undefined);
    throw new InvalidMediaFileError("Jenis atau ukuran foto tidak sesuai dengan berkas unggahan.");
  }

  const [header] = await file.download({ start: 0, end: 15 });
  if (detectImageType(header) !== input.contentType) {
    await file.delete({ ignoreNotFound: true }).catch(() => undefined);
    throw new InvalidMediaFileError("Isi berkas bukan foto dengan format yang didukung.");
  }
  return file;
}

export async function deleteStoredObject(objectPath: string): Promise<void> {
  if (!isGeneratedUploadPath(objectPath)) return;
  try {
    const file = await storage.getObjectEntityFile(objectPath);
    await file.delete({ ignoreNotFound: true });
  } catch (error) {
    if (!(error instanceof ObjectNotFoundError)) throw error;
  }
  const { previewObjectPath, largePreviewObjectPath } = mediaPreviewObjectPaths(objectPath);
  await Promise.all([
    storage.deleteObjectEntityFile(previewObjectPath).catch(() => undefined),
    storage.deleteObjectEntityFile(largePreviewObjectPath).catch(() => undefined),
  ]);
}
