import { createInsertSchema } from "drizzle-zod";
import { customType, index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { z } from "zod/v4";
import { contentItemsTable } from "./content";

export const galleryMediaTable = pgTable(
  "gekrafs_gallery_media",
  {
    id: serial("id").primaryKey(),
    originalName: text("original_name").notNull(),
    objectPath: text("object_path").notNull(),
    previewObjectPath: text("preview_object_path"),
    largePreviewObjectPath: text("large_preview_object_path"),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    altText: text("alt_text").notNull().default(""),
    caption: text("caption"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("gekrafs_gallery_media_object_path_unique").on(table.objectPath),
    index("gekrafs_gallery_media_created_at_idx").on(table.createdAt),
  ],
);

export const galleryAlbumsTable = pgTable(
  "gekrafs_gallery_albums",
  {
    albumId: integer("album_id")
      .primaryKey()
      .references(() => contentItemsTable.id, { onDelete: "cascade" }),
    coverMediaId: integer("cover_media_id").references(() => galleryMediaTable.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("gekrafs_gallery_albums_cover_media_idx").on(table.coverMediaId)],
);

export const galleryAlbumPhotosTable = pgTable(
  "gekrafs_gallery_album_photos",
  {
    id: serial("id").primaryKey(),
    albumId: integer("album_id")
      .notNull()
      .references(() => contentItemsTable.id, { onDelete: "cascade" }),
    mediaId: integer("media_id")
      .notNull()
      .references(() => galleryMediaTable.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("gekrafs_gallery_album_photo_unique").on(table.albumId, table.mediaId),
    index("gekrafs_gallery_album_photo_order_idx").on(table.albumId, table.sortOrder),
    index("gekrafs_gallery_album_photo_media_idx").on(table.mediaId),
  ],
);

const bytea = customType<{ data: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export const storageObjectsTable = pgTable("gekrafs_storage_objects", {
  objectPath: text("object_path").primaryKey(),
  contentType: text("content_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  data: bytea("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertGalleryMediaSchema = createInsertSchema(galleryMediaTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertGalleryMedia = z.infer<typeof insertGalleryMediaSchema>;
export type GalleryMedia = typeof galleryMediaTable.$inferSelect;

export const insertGalleryAlbumSchema = createInsertSchema(galleryAlbumsTable).omit({
  createdAt: true,
  updatedAt: true,
});
export type InsertGalleryAlbum = z.infer<typeof insertGalleryAlbumSchema>;
export type GalleryAlbum = typeof galleryAlbumsTable.$inferSelect;

export const insertGalleryAlbumPhotoSchema = createInsertSchema(galleryAlbumPhotosTable).omit({
  id: true,
  createdAt: true,
});
export type InsertGalleryAlbumPhoto = z.infer<typeof insertGalleryAlbumPhotoSchema>;
export type GalleryAlbumPhoto = typeof galleryAlbumPhotosTable.$inferSelect;
