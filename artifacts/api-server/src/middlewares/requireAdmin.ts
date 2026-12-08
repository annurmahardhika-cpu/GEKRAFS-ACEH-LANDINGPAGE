import { clerkClient, getAuth } from "@clerk/express";
import type { RequestHandler } from "express";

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

export const requireAdmin: RequestHandler = async (req, res, next) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) {
      res.status(401).json({ error: "Silakan masuk ke portal admin." });
      return;
    }

    const user = await clerkClient.users.getUser(userId);
    const role = roleForUser(user);
    if (!role) {
      res.status(403).json({ error: "Akun ini belum memiliki akses CMS GEKRAFS Aceh." });
      return;
    }

    res.locals.userId = userId;
    res.locals.adminRole = role;
    next();
  } catch (error) {
    next(error);
  }
};

export const requireSuperAdmin: RequestHandler = (_req, res, next) => {
  if (res.locals.adminRole !== "super_admin") {
    res.status(403).json({ error: "Hanya Super Admin yang dapat mengelola akses CMS." });
    return;
  }
  next();
};
