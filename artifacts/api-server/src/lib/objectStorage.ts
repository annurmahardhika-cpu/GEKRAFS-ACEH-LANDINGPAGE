import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";

export class ObjectNotFoundError extends Error {
  constructor() {
    super("Object not found");
    this.name = "ObjectNotFoundError";
    Object.setPrototypeOf(this, ObjectNotFoundError.prototype);
  }
}

type StoredObjectRow = {
  object_path: string;
  content_type: string;
  size_bytes: number;
  data: Buffer;
};

/**
 * Small database-backed stand-in for the cloud storage file object.
 * The CMS runs on Vercel, where Replit's object storage sidecar is not
 * available, so uploaded images and their previews live in Postgres (Neon).
 */
export class StoredObject {
  constructor(private readonly row: StoredObjectRow) {}

  get name(): string {
    return this.row.object_path;
  }

  get contentType(): string {
    return this.row.content_type;
  }

  get sizeBytes(): number {
    return this.row.size_bytes;
  }

  get data(): Buffer {
    return this.row.data;
  }

  async exists(): Promise<[boolean]> {
    const result = await pool.query(
      "select 1 from gekrafs_storage_objects where object_path = $1",
      [this.row.object_path],
    );
    return [result.rowCount === 1];
  }

  async getMetadata(): Promise<[{ size: string; contentType: string }]> {
    return [{ size: String(this.row.size_bytes), contentType: this.row.content_type }];
  }

  async download(options?: { start?: number; end?: number }): Promise<[Buffer]> {
    if (options && (options.start !== undefined || options.end !== undefined)) {
      const start = Math.max(0, options.start ?? 0);
      const end = Math.min(this.row.data.length - 1, options.end ?? this.row.data.length - 1);
      return [this.row.data.subarray(start, end + 1)];
    }
    return [this.row.data];
  }

  async delete(_options?: { ignoreNotFound?: boolean }): Promise<void> {
    await pool.query("delete from gekrafs_storage_objects where object_path = $1", [
      this.row.object_path,
    ]);
  }
}

const UPLOAD_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREVIEW_PATH_PATTERN =
  /^\/objects\/uploads\/[0-9a-f-]+-preview-(480|1280)\.webp$/i;

async function upsertObject(
  objectPath: string,
  contents: Buffer,
  contentType: string,
): Promise<void> {
  await pool.query(
    `insert into gekrafs_storage_objects (object_path, content_type, size_bytes, data)
     values ($1, $2, $3, $4)
     on conflict (object_path) do update
       set content_type = excluded.content_type,
           size_bytes = excluded.size_bytes,
           data = excluded.data,
           created_at = now()`,
    [objectPath, contentType, contents.length, contents],
  );
}

export class ObjectStorageService {
  createUploadTarget(): { objectId: string; objectPath: string } {
    const objectId = randomUUID();
    return { objectId, objectPath: `/objects/uploads/${objectId}` };
  }

  isUploadId(value: string): boolean {
    return UPLOAD_ID_PATTERN.test(value);
  }

  async saveUploadedObject(objectId: string, contents: Buffer, contentType: string): Promise<string> {
    if (!this.isUploadId(objectId)) {
      throw new Error("Invalid upload id");
    }
    const objectPath = `/objects/uploads/${objectId}`;
    await upsertObject(objectPath, contents, contentType);
    return objectPath;
  }

  async getObjectEntityFile(objectPath: string): Promise<StoredObject> {
    if (!objectPath.startsWith("/objects/")) {
      throw new ObjectNotFoundError();
    }
    const result = await pool.query<StoredObjectRow>(
      `select object_path, content_type, size_bytes, data
       from gekrafs_storage_objects
       where object_path = $1`,
      [objectPath],
    );
    const row = result.rows[0];
    if (!row) {
      throw new ObjectNotFoundError();
    }
    return new StoredObject({
      ...row,
      data: Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data),
    });
  }

  async downloadObject(file: StoredObject, cacheTtlSec = 3600): Promise<Response> {
    const bytes = new Uint8Array(file.data);
    return new Response(bytes, {
      headers: {
        "Content-Type": file.contentType || "application/octet-stream",
        "Cache-Control": `private, max-age=${cacheTtlSec}`,
        "Content-Length": String(bytes.byteLength),
      },
    });
  }

  async searchPublicObject(_filePath: string): Promise<StoredObject | null> {
    return null;
  }

  async saveObjectEntityFile(
    objectPath: string,
    contents: Buffer,
    contentType: string,
  ): Promise<void> {
    if (!PREVIEW_PATH_PATTERN.test(objectPath)) {
      throw new Error("Invalid gallery preview path");
    }
    await upsertObject(objectPath, contents, contentType);
  }

  async deleteObjectEntityFile(objectPath: string): Promise<void> {
    if (!PREVIEW_PATH_PATTERN.test(objectPath)) {
      return;
    }
    await pool.query("delete from gekrafs_storage_objects where object_path = $1", [objectPath]);
  }
}
