import { clerkClient, getAuth } from "@clerk/express";
import type { RequestHandler } from "express";

export type AdminRole = "super_admin" | "editor" | "publisher";

export const requireAdmin: RequestHandler = async (req, res, next) => {
  try {
    const { userId } = getAuth(req);
    if (!userId) {
      res.status(401).json({ error: "Silakan masuk ke portal admin." });
      return;
    }

    const user = await clerkClient.users.getUser(userId);
    const email = user.emailAddresses.find(
      (address) => address.id === user.primaryEmailAddressId,
    )?.emailAddress;
    const roleFromMetadata = user.publicMetadata.role;
    const role: AdminRole | null =
      email?.toLowerCase() === process.env.GEKRAFS_SUPER_ADMIN_EMAIL?.toLowerCase()
        ? "super_admin"
        : roleFromMetadata === "editor" ||
            roleFromMetadata === "publisher" ||
            roleFromMetadata === "super_admin"
          ? roleFromMetadata
          : null;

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
