import { pool } from "@workspace/db";
import { logger } from "./logger";

const REQUIRED_TABLES = [
  "gekrafs_content_items",
  "gekrafs_contact_submissions",
  "gekrafs_leadership_terms",
  "gekrafs_leadership_members",
  "gekrafs_audit_events",
  "gekrafs_gallery_media",
  "gekrafs_gallery_album_photos",
  "gekrafs_gallery_albums",
  "gekrafs_storage_objects",
];

// Idempotent version of the Drizzle migration in lib/db/drizzle.
// Safe to run repeatedly: types, tables, constraints, and indexes are only
// created when they do not exist yet.
const SCHEMA_SQL = `
DO $$ BEGIN
  CREATE TYPE "public"."gekrafs_content_status" AS ENUM ('draft', 'review', 'published', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."gekrafs_content_type" AS ENUM ('article', 'activity', 'program', 'page', 'person', 'partner', 'album');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."gekrafs_leadership_status" AS ENUM ('draft', 'published', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "gekrafs_contact_submissions" (
  "id" serial PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "email" text NOT NULL,
  "organization" text,
  "message" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "gekrafs_content_items" (
  "id" serial PRIMARY KEY NOT NULL,
  "type" "gekrafs_content_type" NOT NULL,
  "title" text NOT NULL,
  "slug" text NOT NULL,
  "excerpt" text,
  "body" text,
  "image_url" text,
  "category" text,
  "status" "gekrafs_content_status" DEFAULT 'draft' NOT NULL,
  "published_at" timestamp with time zone,
  "created_by" text,
  "updated_by" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "gekrafs_leadership_terms" (
  "id" serial PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "starts_on" date,
  "ends_on" date,
  "status" "gekrafs_leadership_status" DEFAULT 'draft' NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_by" text,
  "updated_by" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "gekrafs_leadership_members" (
  "id" serial PRIMARY KEY NOT NULL,
  "term_id" integer NOT NULL,
  "name" text NOT NULL,
  "role" text,
  "division" text,
  "photo_url" text,
  "bio" text,
  "hierarchy_level" integer DEFAULT 0 NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "status" "gekrafs_leadership_status" DEFAULT 'draft' NOT NULL,
  "created_by" text,
  "updated_by" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "gekrafs_audit_events" (
  "id" serial PRIMARY KEY NOT NULL,
  "actor_user_id" text NOT NULL,
  "action" text NOT NULL,
  "target_type" text NOT NULL,
  "target_id" text,
  "before_state" jsonb,
  "after_state" jsonb,
  "outcome" text DEFAULT 'pending' NOT NULL,
  "details" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "gekrafs_gallery_media" (
  "id" serial PRIMARY KEY NOT NULL,
  "original_name" text NOT NULL,
  "object_path" text NOT NULL,
  "preview_object_path" text,
  "large_preview_object_path" text,
  "content_type" text NOT NULL,
  "size_bytes" integer NOT NULL,
  "alt_text" text DEFAULT '' NOT NULL,
  "caption" text,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "gekrafs_gallery_album_photos" (
  "id" serial PRIMARY KEY NOT NULL,
  "album_id" integer NOT NULL,
  "media_id" integer NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "gekrafs_gallery_albums" (
  "album_id" integer PRIMARY KEY NOT NULL,
  "cover_media_id" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "gekrafs_storage_objects" (
  "object_path" text PRIMARY KEY NOT NULL,
  "content_type" text NOT NULL,
  "size_bytes" integer NOT NULL,
  "data" bytea NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

DO $$ BEGIN
  ALTER TABLE "gekrafs_leadership_members" ADD CONSTRAINT "gekrafs_leadership_members_term_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."gekrafs_leadership_terms"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "gekrafs_gallery_album_photos" ADD CONSTRAINT "gekrafs_gallery_album_photos_album_id_gekrafs_content_items_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."gekrafs_content_items"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "gekrafs_gallery_album_photos" ADD CONSTRAINT "gekrafs_gallery_album_photos_media_id_gekrafs_gallery_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."gekrafs_gallery_media"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "gekrafs_gallery_albums" ADD CONSTRAINT "gekrafs_gallery_albums_album_id_gekrafs_content_items_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."gekrafs_content_items"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "gekrafs_gallery_albums" ADD CONSTRAINT "gekrafs_gallery_albums_cover_media_id_gekrafs_gallery_media_id_fk" FOREIGN KEY ("cover_media_id") REFERENCES "public"."gekrafs_gallery_media"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "gekrafs_content_slug_unique" ON "gekrafs_content_items" USING btree ("slug");
CREATE INDEX IF NOT EXISTS "gekrafs_leadership_members_order_idx" ON "gekrafs_leadership_members" USING btree ("term_id", "hierarchy_level", "sort_order", "id");
CREATE INDEX IF NOT EXISTS "gekrafs_leadership_terms_order_idx" ON "gekrafs_leadership_terms" USING btree ("sort_order", "id");
CREATE INDEX IF NOT EXISTS "gekrafs_audit_events_created_at_idx" ON "gekrafs_audit_events" USING btree ("created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "gekrafs_gallery_album_photo_unique" ON "gekrafs_gallery_album_photos" USING btree ("album_id", "media_id");
CREATE INDEX IF NOT EXISTS "gekrafs_gallery_album_photo_order_idx" ON "gekrafs_gallery_album_photos" USING btree ("album_id", "sort_order");
CREATE INDEX IF NOT EXISTS "gekrafs_gallery_album_photo_media_idx" ON "gekrafs_gallery_album_photos" USING btree ("media_id");
CREATE INDEX IF NOT EXISTS "gekrafs_gallery_albums_cover_media_idx" ON "gekrafs_gallery_albums" USING btree ("cover_media_id");
CREATE UNIQUE INDEX IF NOT EXISTS "gekrafs_gallery_media_object_path_unique" ON "gekrafs_gallery_media" USING btree ("object_path");
CREATE INDEX IF NOT EXISTS "gekrafs_gallery_media_created_at_idx" ON "gekrafs_gallery_media" USING btree ("created_at");
`;

async function ensureDatabaseSchema(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(918273645)");
    const existing = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name = ANY($1::text[])`,
      [REQUIRED_TABLES],
    );
    if ((existing.rows[0]?.count ?? 0) < REQUIRED_TABLES.length) {
      await client.query(SCHEMA_SQL);
      logger.info("Database schema created automatically");
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

let schemaPromise: Promise<void> | null = null;

export function ensureSchemaOnce(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = ensureDatabaseSchema().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}
