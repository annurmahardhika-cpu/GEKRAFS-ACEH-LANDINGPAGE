import { desc } from "drizzle-orm";
import { clerkClient } from "@clerk/express";
import {
  CreateAdminInvitationBody,
  CreateAdminInvitationResponse,
  GetAdminAuditEventsQueryParams,
  GetAdminAuditEventsResponse,
  GetAdminUsersResponse,
  RevokeAdminInvitationParams,
  RevokeAdminInvitationResponse,
  UpdateAdminUserBody,
  UpdateAdminUserParams,
  UpdateAdminUserResponse,
} from "@workspace/api-zod";
import { auditEventsTable, db } from "@workspace/db";
import { beginAuditEvent, finishAuditEvent } from "../lib/audit";
import { requireAdmin, requireSuperAdmin, roleForUser } from "../middlewares/requireAdmin";
import { Router, type IRouter } from "express";

const router: IRouter = Router();
type ClerkUser = Awaited<ReturnType<typeof clerkClient.users.getUser>>;
type ClerkInvitation =
  Awaited<ReturnType<typeof clerkClient.invitations.getInvitationList>>["data"][number];

const roleNames = ["super_admin", "editor", "publisher"] as const;
type AdminRole = (typeof roleNames)[number];

function primaryEmail(user: ClerkUser): string | null {
  return (
    user.emailAddresses.find((address) => address.id === user.primaryEmailAddressId)?.emailAddress ??
    user.emailAddresses[0]?.emailAddress ??
    null
  );
}

function invitationRole(invitation: ClerkInvitation): AdminRole | null {
  const role = invitation.publicMetadata?.role;
  return roleNames.includes(role as AdminRole) ? (role as AdminRole) : null;
}

function toAdminUser(user: ClerkUser) {
  return {
    id: user.id,
    emailAddress: primaryEmail(user),
    firstName: user.firstName,
    lastName: user.lastName,
    role: roleForUser(user),
    banned: user.banned,
    createdAt: new Date(user.createdAt),
  };
}

function toAdminInvitation(invitation: ClerkInvitation) {
  return {
    id: invitation.id,
    emailAddress: invitation.emailAddress,
    role: invitationRole(invitation),
    status: invitation.status,
    createdAt: new Date(invitation.createdAt),
  };
}

function clerkErrorCode(error: unknown): string {
  if (typeof error !== "object" || error === null || !("errors" in error)) {
    return "clerk_request_failed";
  }
  const errors = (error as { errors?: Array<{ code?: string }> }).errors;
  return errors?.[0]?.code ?? "clerk_request_failed";
}

async function listAllClerkUsers(): Promise<ClerkUser[]> {
  const users: ClerkUser[] = [];
  let offset = 0;
  for (let pageIndex = 0; pageIndex < 20; pageIndex += 1) {
    const page = await clerkClient.users.getUserList({ limit: 100, offset });
    users.push(...page.data);
    if (page.data.length < 100 || users.length >= page.totalCount) return users;
    offset += page.data.length;
  }
  throw new Error("Jumlah akun Clerk melampaui batas daftar CMS.");
}

async function activeSuperAdminCount(exceptUserId?: string): Promise<number> {
  const users = await listAllClerkUsers();
  return users.filter(
    (user) =>
      user.id !== exceptUserId &&
      !user.banned &&
      roleForUser(user) === "super_admin",
  ).length;
}

router.get("/admin/users", requireAdmin, requireSuperAdmin, async (_req, res): Promise<void> => {
  const [users, invitationPage] = await Promise.all([
    listAllClerkUsers(),
    clerkClient.invitations.getInvitationList({ limit: 100, orderBy: "-created_at" }),
  ]);
  const invitations = invitationPage.data
    .filter((invitation) => invitation.status === "pending")
    .map(toAdminInvitation);

  res.json(
    GetAdminUsersResponse.parse({
      users: users.map(toAdminUser),
      invitations,
    }),
  );
});

router.post(
  "/admin/invitations",
  requireAdmin,
  requireSuperAdmin,
  async (req, res): Promise<void> => {
    const parsed = CreateAdminInvitationBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Email dan peran undangan tidak valid." });
      return;
    }

    const emailAddress = parsed.data.emailAddress.trim().toLowerCase();
    const role = parsed.data.role;
    const redirectUrl = parsed.data.redirectUrl;
    const superAdminEmail = process.env.GEKRAFS_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
    if (emailAddress === superAdminEmail) {
      res.status(409).json({ error: "Akun Super Admin utama sudah dikonfigurasi." });
      return;
    }

    if (redirectUrl) {
      try {
        const target = new URL(redirectUrl);
        const requestOrigin = req.get("origin");
        const isSignUpPath = /(?:^|\/)sign-up\/?$/.test(target.pathname);
        if (
          !requestOrigin ||
          new URL(requestOrigin).origin !== target.origin ||
          !isSignUpPath ||
          target.search ||
          target.hash
        ) {
          res.status(400).json({ error: "Alamat aktivasi harus berada pada situs CMS ini." });
          return;
        }
      } catch {
        res.status(400).json({ error: "Alamat aktivasi tidak valid." });
        return;
      }
    }

    const [existingUsers, invitationPage] = await Promise.all([
      clerkClient.users.getUserList({ emailAddress: [emailAddress], limit: 5 }),
      clerkClient.invitations.getInvitationList({ query: emailAddress, limit: 100 }),
    ]);
    const exactPendingInvitation = invitationPage.data.find(
      (invitation) =>
        invitation.emailAddress.toLowerCase() === emailAddress &&
        invitation.status === "pending",
    );
    if (existingUsers.data.length > 0 || exactPendingInvitation) {
      res.status(409).json({
        error: existingUsers.data.length
          ? "Akun sudah terdaftar. Ubah perannya dari daftar akun."
          : "Undangan untuk alamat ini masih aktif.",
      });
      return;
    }

    const actorUserId = String(res.locals.userId);
    const auditId = await beginAuditEvent({
      actorUserId,
      action: "admin.invitation.create",
      targetType: "invitation",
      details: { emailAddress, role },
    });
    try {
      const invitation = await clerkClient.invitations.createInvitation({
        emailAddress,
        notify: true,
        redirectUrl: redirectUrl ?? "/sign-up",
        publicMetadata: { role },
      });
      const response = toAdminInvitation(invitation);
      await finishAuditEvent(auditId, "success", {
        afterState: {
          emailAddress,
          role,
          status: invitation.status,
          invitationId: invitation.id,
        },
      });
      res.status(201).json(CreateAdminInvitationResponse.parse(response));
    } catch (error) {
      await finishAuditEvent(auditId, "failed", {
        details: { emailAddress, role, errorCode: clerkErrorCode(error) },
      });
      if (clerkErrorCode(error) === "form_identifier_exists") {
        res.status(409).json({ error: "Akun atau undangan untuk alamat ini sudah ada." });
        return;
      }
      req.log.error(
        { errorCode: clerkErrorCode(error), auditId },
        "Clerk admin invitation failed",
      );
      res.status(502).json({ error: "Undangan gagal dikirim. Silakan coba kembali." });
    }
  },
);

router.delete(
  "/admin/invitations/:id",
  requireAdmin,
  requireSuperAdmin,
  async (req, res): Promise<void> => {
    const parsed = RevokeAdminInvitationParams.safeParse(req.params);
    if (!parsed.success) {
      res.status(400).json({ error: "ID undangan tidak valid." });
      return;
    }

    const invitationPage = await clerkClient.invitations.getInvitationList({
      query: parsed.data.id,
      limit: 20,
    });
    const invitation = invitationPage.data.find((item) => item.id === parsed.data.id);
    if (!invitation) {
      res.status(404).json({ error: "Undangan tidak ditemukan atau sudah tidak aktif." });
      return;
    }
    if (invitation.status !== "pending") {
      res.status(409).json({ error: "Undangan yang sudah digunakan tidak dapat dibatalkan." });
      return;
    }

    const auditId = await beginAuditEvent({
      actorUserId: String(res.locals.userId),
      action: "admin.invitation.revoke",
      targetType: "invitation",
      targetId: invitation.id,
      beforeState: {
        emailAddress: invitation.emailAddress,
        role: invitationRole(invitation),
        status: invitation.status,
      },
    });
    try {
      const revoked = await clerkClient.invitations.revokeInvitation(invitation.id);
      await finishAuditEvent(auditId, "success", {
        afterState: {
          emailAddress: revoked.emailAddress,
          role: invitationRole(revoked),
          status: revoked.status,
        },
      });
      res.json(RevokeAdminInvitationResponse.parse(toAdminInvitation(revoked)));
    } catch (error) {
      await finishAuditEvent(auditId, "failed", {
        details: { errorCode: clerkErrorCode(error) },
      });
      req.log.error(
        { errorCode: clerkErrorCode(error), auditId },
        "Clerk invitation revocation failed",
      );
      res.status(502).json({ error: "Undangan gagal dibatalkan. Silakan coba kembali." });
    }
  },
);

router.patch(
  "/admin/users/:id",
  requireAdmin,
  requireSuperAdmin,
  async (req, res): Promise<void> => {
    const parsedParams = UpdateAdminUserParams.safeParse(req.params);
    const parsedBody = UpdateAdminUserBody.safeParse(req.body);
    if (!parsedParams.success || !parsedBody.success) {
      res.status(400).json({ error: "Perubahan akun admin tidak valid." });
      return;
    }
    const updates = parsedBody.data;
    if (Object.keys(updates).length !== 1) {
      res.status(400).json({ error: "Ubah satu pengaturan akun dalam satu tindakan." });
      return;
    }

    let user: ClerkUser;
    try {
      user = await clerkClient.users.getUser(parsedParams.data.id);
    } catch (error) {
      if (clerkErrorCode(error) === "resource_not_found") {
        res.status(404).json({ error: "Akun tidak ditemukan." });
        return;
      }
      throw error;
    }

    const actorUserId = String(res.locals.userId);
    const emailAddress = primaryEmail(user);
    const isConfiguredSuperAdmin =
      emailAddress?.toLowerCase() === process.env.GEKRAFS_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
    const currentRole = roleForUser(user);
    const isActive = !user.banned;
    const beforeState = { role: currentRole, active: isActive };

    if (parsedParams.data.id === actorUserId) {
      res.status(400).json({ error: "Anda tidak dapat mengubah atau menonaktifkan akun sendiri." });
      return;
    }
    if (isConfiguredSuperAdmin) {
      res.status(400).json({ error: "Akun Super Admin utama tidak dapat diubah dari CMS." });
      return;
    }

    if (updates.role !== undefined) {
      if (updates.role === currentRole) {
        res.json(UpdateAdminUserResponse.parse(toAdminUser(user)));
        return;
      }
      if (currentRole === "super_admin" && updates.role !== "super_admin") {
        if ((await activeSuperAdminCount(parsedParams.data.id)) === 0) {
          res.status(409).json({ error: "CMS harus memiliki setidaknya satu Super Admin aktif." });
          return;
        }
      }

      const auditId = await beginAuditEvent({
        actorUserId,
        action: "admin.role.change",
        targetType: "user",
        targetId: user.id,
        beforeState,
        details: { emailAddress },
      });
      try {
        const updated = await clerkClient.users.updateUserMetadata(user.id, {
          publicMetadata: { role: updates.role },
        });
        await finishAuditEvent(auditId, "success", {
          afterState: { role: roleForUser(updated), active: !updated.banned },
        });
        res.json(UpdateAdminUserResponse.parse(toAdminUser(updated)));
      } catch (error) {
        await finishAuditEvent(auditId, "failed", {
          details: { emailAddress, errorCode: clerkErrorCode(error) },
        });
        req.log.error({ errorCode: clerkErrorCode(error), auditId }, "Clerk role update failed");
        res.status(502).json({ error: "Peran akun gagal diperbarui. Silakan coba kembali." });
      }
      return;
    }

    const shouldBeActive = updates.active;
    if (shouldBeActive === isActive) {
      res.json(UpdateAdminUserResponse.parse(toAdminUser(user)));
      return;
    }
    if (
      !shouldBeActive &&
      currentRole === "super_admin" &&
      (await activeSuperAdminCount(user.id)) === 0
    ) {
      res.status(409).json({ error: "CMS harus memiliki setidaknya satu Super Admin aktif." });
      return;
    }

    const auditId = await beginAuditEvent({
      actorUserId,
      action: shouldBeActive ? "admin.account.reactivate" : "admin.account.deactivate",
      targetType: "user",
      targetId: user.id,
      beforeState,
      details: { emailAddress },
    });
    try {
      const updated = shouldBeActive
        ? await clerkClient.users.unbanUser(user.id)
        : await clerkClient.users.banUser(user.id);
      await finishAuditEvent(auditId, "success", {
        afterState: { role: roleForUser(updated), active: !updated.banned },
      });
      res.json(UpdateAdminUserResponse.parse(toAdminUser(updated)));
    } catch (error) {
      await finishAuditEvent(auditId, "failed", {
        details: { emailAddress, errorCode: clerkErrorCode(error) },
      });
      req.log.error({ errorCode: clerkErrorCode(error), auditId }, "Clerk account status update failed");
      res.status(502).json({ error: "Status akun gagal diperbarui. Silakan coba kembali." });
    }
  },
);

router.get(
  "/admin/audit-events",
  requireAdmin,
  requireSuperAdmin,
  async (req, res): Promise<void> => {
    const parsed = GetAdminAuditEventsQueryParams.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: "Jumlah catatan audit tidak valid." });
      return;
    }
    const events = await db
      .select()
      .from(auditEventsTable)
      .orderBy(desc(auditEventsTable.createdAt), desc(auditEventsTable.id))
      .limit(parsed.data.limit);
    res.json(GetAdminAuditEventsResponse.parse(events));
  },
);

export default router;
