import {
  date,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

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

export const leadershipStatusEnum = pgEnum("gekrafs_leadership_status", [
  "draft",
  "published",
  "archived",
]);

export const leadershipTermsTable = pgTable(
  "gekrafs_leadership_terms",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    startsOn: date("starts_on", { mode: "string" }),
    endsOn: date("ends_on", { mode: "string" }),
    status: leadershipStatusEnum("status").notNull().default("draft"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("gekrafs_leadership_terms_order_idx").on(table.sortOrder, table.id)],
);

export const leadershipMembersTable = pgTable(
  "gekrafs_leadership_members",
  {
    id: serial("id").primaryKey(),
    termId: integer("term_id").notNull(),
    name: text("name").notNull(),
    role: text("role"),
    division: text("division"),
    photoUrl: text("photo_url"),
    bio: text("bio"),
    hierarchyLevel: integer("hierarchy_level").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
    status: leadershipStatusEnum("status").notNull().default("draft"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    foreignKey({
      columns: [table.termId],
      foreignColumns: [leadershipTermsTable.id],
      name: "gekrafs_leadership_members_term_id_fk",
    }).onDelete("cascade"),
    index("gekrafs_leadership_members_order_idx").on(
      table.termId,
      table.hierarchyLevel,
      table.sortOrder,
      table.id,
    ),
  ],
);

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
