import { pgEnum, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const contentTypeEnum = pgEnum("gekrafs_content_type", [
  "article",
  "activity",
  "program",
  "page",
  "person",
  "partner",
  "album",
]);

export const contentStatusEnum = pgEnum("gekrafs_content_status", [
  "draft",
  "review",
  "published",
  "archived",
]);

export const contentItemsTable = pgTable(
  "gekrafs_content_items",
  {
    id: serial("id").primaryKey(),
    type: contentTypeEnum("type").notNull(),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    excerpt: text("excerpt"),
    body: text("body"),
    imageUrl: text("image_url"),
    category: text("category"),
    status: contentStatusEnum("status").notNull().default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [uniqueIndex("gekrafs_content_slug_unique").on(table.slug)],
);

export const contactSubmissionsTable = pgTable("gekrafs_contact_submissions", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  organization: text("organization"),
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
