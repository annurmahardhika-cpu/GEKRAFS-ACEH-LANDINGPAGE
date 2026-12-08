import type { Request, RequestHandler } from "express";

export type MediaAdminRole = "super_admin" | "editor" | "publisher";

export type AdminAccessDenial = "unauthenticated" | "forbidden";

export function adminAccessDenial(
  userId: string | null | undefined,
  role: MediaAdminRole | null | undefined,
): AdminAccessDenial | null {
  if (!userId) return "unauthenticated";
  if (!role) return "forbidden";
  return null;
}

export function createAdminAuthMiddleware<TUser>(
  getUserId: (req: Request) => string | null,
  getUser: (userId: string) => Promise<TUser>,
  getRole: (user: TUser) => MediaAdminRole | null,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const userId = getUserId(req);
      if (!userId || adminAccessDenial(userId, null) === "unauthenticated") {
        res.status(401).json({ error: "Silakan masuk ke portal admin." });
        return;
      }

      const role = getRole(await getUser(userId));
      if (adminAccessDenial(userId, role) === "forbidden") {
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
}

export function canManageMedia(role: MediaAdminRole | null | undefined): boolean {
  return role === "super_admin" || role === "editor";
}

export function isPublishedAlbum(type: string, status: string): boolean {
  return type === "album" && status === "published";
}

export function isMediaPubliclyLinked(
  albums: readonly { type: string; status: string }[],
): boolean {
  return albums.some(({ type, status }) => isPublishedAlbum(type, status));
}

export const PUBLIC_MEDIA_CACHE_CONTROL = "public, max-age=60";
