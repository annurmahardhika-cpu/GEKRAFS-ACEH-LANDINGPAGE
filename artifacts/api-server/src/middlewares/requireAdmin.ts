import { clerkClient, getAuth } from "@clerk/express";
import type { RequestHandler } from "express";
import { createAdminAuthMiddleware } from "../lib/mediaAccess";

export type AdminRole = "super_admin" | "editor" | "publisher";
type ClerkUser = Awaited<ReturnType<typeof clerkClient.users.getUser>>;

export function roleForUser(user: ClerkUser): AdminRole | null {
  const email = user.emailAddresses.find(
    (address) => address.id === user.primaryEmailAddressId,
  )?.emailAddress;
  const roleFromMetadata = user.publicMetadata.role;
  if (email?.toLowerCase() === process.env.GEKRAFS_SUPER_ADMIN_EMAIL?.toLowerCase()) {
    return "super_admin";
  }
  return roleFromMetadata === "editor" ||
    roleFromMetadata === "publisher" ||
    roleFromMetadata === "super_admin"
    ? roleFromMetadata
    : null;
}

export const requireAdmin = createAdminAuthMiddleware(
  (req) => getAuth(req).userId,
  (userId) => clerkClient.users.getUser(userId),
  roleForUser,
);

export const requireSuperAdmin: RequestHandler = (_req, res, next) => {
  if (res.locals.adminRole !== "super_admin") {
    res.status(403).json({ error: "Hanya Super Admin yang dapat mengelola akses CMS." });
    return;
  }
  next();
};
