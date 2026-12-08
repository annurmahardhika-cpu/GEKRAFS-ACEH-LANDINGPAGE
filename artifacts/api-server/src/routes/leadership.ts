import { and, asc, eq, inArray } from "drizzle-orm";
import { Router, type IRouter, type Response } from "express";
import {
  CreateLeadershipMemberBody,
  CreateLeadershipMemberParams,
  CreateLeadershipMemberResponse,
  CreateLeadershipTermBody,
  CreateLeadershipTermResponse,
  GetAdminLeadershipResponse,
  GetPublicLeadershipResponse,
  UpdateLeadershipMemberBody,
  UpdateLeadershipMemberParams,
  UpdateLeadershipMemberResponse,
  UpdateLeadershipTermBody,
  UpdateLeadershipTermParams,
  UpdateLeadershipTermResponse,
} from "@workspace/api-zod";
import {
  contentItemsTable,
  db,
  leadershipMembersTable,
  leadershipTermsTable,
} from "@workspace/db";
import { requireAdmin, type AdminRole } from "../middlewares/requireAdmin";
import { storageObjectUrl } from "../lib/media";

const router: IRouter = Router();

function mayManage(role: AdminRole, res: Response) {
  if (role === "publisher") {
    res.status(403).json({ error: "Penerbit hanya dapat mengelola status publikasi konten." });
    return false;
  }
  return true;
}

function mayChangeStatus(role: AdminRole, status: string | undefined) {
  return role === "super_admin" || (status !== "published" && status !== "archived");
}

function dateString(value: Date | string | null | undefined) {
  if (value == null) return value;
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

function validTermDates(
  startsOn: Date | string | null | undefined,
  endsOn: Date | string | null | undefined,
) {
  const start = dateString(startsOn);
  const end = dateString(endsOn);
  return !start || !end || start <= end;
}

router.get("/public/leadership", async (_req, res, next): Promise<void> => {
  try {
    const terms = await db
      .select()
      .from(leadershipTermsTable)
      .where(inArray(leadershipTermsTable.status, ["published", "archived"]))
      .orderBy(asc(leadershipTermsTable.sortOrder), asc(leadershipTermsTable.id));
    const termIds = terms.map((term) => term.id);
    const members = termIds.length
      ? await db
          .select()
          .from(leadershipMembersTable)
          .where(
            and(
              inArray(leadershipMembersTable.termId, termIds),
              inArray(leadershipMembersTable.status, ["published", "archived"]),
            ),
          )
          .orderBy(
            asc(leadershipMembersTable.termId),
            asc(leadershipMembersTable.hierarchyLevel),
            asc(leadershipMembersTable.sortOrder),
            asc(leadershipMembersTable.id),
          )
      : [];
    const legacyProfiles = await db
      .select()
      .from(contentItemsTable)
      .where(and(eq(contentItemsTable.type, "person"), eq(contentItemsTable.status, "published")))
      .orderBy(asc(contentItemsTable.id));
    const termsById = new Map(terms.map((term) => [term.id, term]));
    const membersByTerm = new Map<number, typeof members>();
    for (const member of members) {
      if (member.status === "archived" && termsById.get(member.termId)?.status !== "archived") {
        continue;
      }
      membersByTerm.set(member.termId, [...(membersByTerm.get(member.termId) ?? []), member]);
    }

    res.json(
      GetPublicLeadershipResponse.parse({
        terms: terms.map((term) => ({
          ...term,
          members: (membersByTerm.get(term.id) ?? []).map((member) => ({
            ...member,
            photoUrl: member.photoUrl?.startsWith("/objects/")
              ? storageObjectUrl(member.photoUrl)
              : member.photoUrl,
          })),
        })),
        legacyProfiles: legacyProfiles.map((profile) => ({
          ...profile,
          imageUrl: profile.imageUrl?.startsWith("/objects/")
            ? storageObjectUrl(profile.imageUrl)
            : profile.imageUrl,
        })),
      }),
    );
  } catch (error) {
    next(error);
  }
});

router.get("/admin/leadership", requireAdmin, async (_req, res, next): Promise<void> => {
  try {
    const [terms, members] = await Promise.all([
      db.select().from(leadershipTermsTable).orderBy(asc(leadershipTermsTable.sortOrder), asc(leadershipTermsTable.id)),
      db
        .select()
        .from(leadershipMembersTable)
        .orderBy(
          asc(leadershipMembersTable.termId),
          asc(leadershipMembersTable.hierarchyLevel),
          asc(leadershipMembersTable.sortOrder),
          asc(leadershipMembersTable.id),
        ),
    ]);
    res.json(GetAdminLeadershipResponse.parse({ terms, members }));
  } catch (error) {
    next(error);
  }
});

router.post("/admin/leadership/terms", requireAdmin, async (req, res, next): Promise<void> => {
  try {
    const input = CreateLeadershipTermBody.parse(req.body);
    const role = res.locals.adminRole as AdminRole;
    if (!mayManage(role, res)) return;
    if (!validTermDates(input.startsOn, input.endsOn)) {
      res.status(400).json({ error: "Tanggal akhir periode harus setelah tanggal mulai." });
      return;
    }
    const [created] = await db
      .insert(leadershipTermsTable)
      .values({
        ...input,
        startsOn: dateString(input.startsOn),
        endsOn: dateString(input.endsOn),
        status: "draft",
        createdBy: String(res.locals.userId),
        updatedBy: String(res.locals.userId),
      })
      .returning();
    res.status(201).json(CreateLeadershipTermResponse.parse(created));
  } catch (error) {
    next(error);
  }
});

router.patch(
  "/admin/leadership/terms/:termId",
  requireAdmin,
  async (req, res, next): Promise<void> => {
    try {
      const { termId } = UpdateLeadershipTermParams.parse(req.params);
      const updates = UpdateLeadershipTermBody.parse(req.body);
      const role = res.locals.adminRole as AdminRole;
      if (!mayManage(role, res)) return;
      if (!mayChangeStatus(role, updates.status)) {
        res.status(403).json({ error: "Hanya Super Admin yang dapat menerbitkan atau mengarsipkan periode." });
        return;
      }
      const [existing] = await db
        .select({ startsOn: leadershipTermsTable.startsOn, endsOn: leadershipTermsTable.endsOn })
        .from(leadershipTermsTable)
        .where(eq(leadershipTermsTable.id, termId));
      if (!existing) {
        res.status(404).json({ error: "Periode tidak ditemukan." });
        return;
      }
      const startsOn = updates.startsOn === undefined ? existing.startsOn : dateString(updates.startsOn);
      const endsOn = updates.endsOn === undefined ? existing.endsOn : dateString(updates.endsOn);
      if (!validTermDates(startsOn, endsOn)) {
        res.status(400).json({ error: "Tanggal akhir periode harus setelah tanggal mulai." });
        return;
      }
      const { startsOn: startsOnInput, endsOn: endsOnInput, ...termUpdates } = updates;
      const [updated] = await db
        .update(leadershipTermsTable)
        .set({
          ...termUpdates,
          ...(startsOnInput !== undefined ? { startsOn: dateString(startsOnInput) } : {}),
          ...(endsOnInput !== undefined ? { endsOn: dateString(endsOnInput) } : {}),
          updatedBy: String(res.locals.userId),
          updatedAt: new Date(),
        })
        .where(eq(leadershipTermsTable.id, termId))
        .returning();
      res.json(UpdateLeadershipTermResponse.parse(updated));
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  "/admin/leadership/terms/:termId/members",
  requireAdmin,
  async (req, res, next): Promise<void> => {
    try {
      const { termId } = CreateLeadershipMemberParams.parse(req.params);
      const input = CreateLeadershipMemberBody.parse(req.body);
      const role = res.locals.adminRole as AdminRole;
      if (!mayManage(role, res)) return;
      const [term] = await db
        .select({ id: leadershipTermsTable.id })
        .from(leadershipTermsTable)
        .where(eq(leadershipTermsTable.id, termId));
      if (!term) {
        res.status(404).json({ error: "Periode tidak ditemukan." });
        return;
      }
      const [created] = await db
        .insert(leadershipMembersTable)
        .values({
          ...input,
          termId,
          status: "draft",
          createdBy: String(res.locals.userId),
          updatedBy: String(res.locals.userId),
        })
        .returning();
      res.status(201).json(CreateLeadershipMemberResponse.parse(created));
    } catch (error) {
      next(error);
    }
  },
);

router.patch(
  "/admin/leadership/members/:memberId",
  requireAdmin,
  async (req, res, next): Promise<void> => {
    try {
      const { memberId } = UpdateLeadershipMemberParams.parse(req.params);
      const updates = UpdateLeadershipMemberBody.parse(req.body);
      const role = res.locals.adminRole as AdminRole;
      if (!mayManage(role, res)) return;
      if (!mayChangeStatus(role, updates.status)) {
        res.status(403).json({ error: "Hanya Super Admin yang dapat menerbitkan atau mengarsipkan anggota." });
        return;
      }
      const [updated] = await db
        .update(leadershipMembersTable)
        .set({ ...updates, updatedBy: String(res.locals.userId), updatedAt: new Date() })
        .where(eq(leadershipMembersTable.id, memberId))
        .returning();
      if (!updated) {
        res.status(404).json({ error: "Anggota tidak ditemukan." });
        return;
      }
      res.json(UpdateLeadershipMemberResponse.parse(updated));
    } catch (error) {
      next(error);
    }
  },
);

export default router;
