import assert from "node:assert/strict";
import test from "node:test";
import {
  adminAccessDenial,
  canManageMedia,
  createAdminAuthMiddleware,
  isMediaPubliclyLinked,
  isPublishedAlbum,
  PUBLIC_MEDIA_CACHE_CONTROL,
} from "../src/lib/mediaAccess.ts";

test("admin media library requires a signed-in user with an admin role", () => {
  assert.equal(adminAccessDenial(null, null), "unauthenticated");
  assert.equal(adminAccessDenial(undefined, null), "unauthenticated");
  assert.equal(adminAccessDenial("user-1", null), "forbidden");
  assert.equal(adminAccessDenial("user-1", "editor"), null);
  assert.equal(adminAccessDenial("user-1", "publisher"), null);
});

test("unauthenticated admin media requests stop before accessing user data", async () => {
  let userLookupCount = 0;
  let nextCalled = false;
  let responseStatus = 200;
  let responseBody: unknown;
  const response = {
    locals: {},
    status(status: number) {
      responseStatus = status;
      return this;
    },
    json(body: unknown) {
      responseBody = body;
      return this;
    },
  };
  const middleware = createAdminAuthMiddleware(
    () => null,
    async () => {
      userLookupCount += 1;
      throw new Error("No user lookup should occur without a session.");
    },
    () => "editor",
  );

  await middleware(
    {} as never,
    response as never,
    (() => {
      nextCalled = true;
    }) as never,
  );

  assert.equal(responseStatus, 401);
  assert.deepEqual(responseBody, { error: "Silakan masuk ke portal admin." });
  assert.equal(userLookupCount, 0);
  assert.equal(nextCalled, false);
});

test("only editors and super admins can manage or upload media", () => {
  assert.equal(canManageMedia("editor"), true);
  assert.equal(canManageMedia("super_admin"), true);
  assert.equal(canManageMedia("publisher"), false);
  assert.equal(canManageMedia(null), false);
});

test("only media linked to a published album is publicly retrievable", () => {
  assert.equal(isPublishedAlbum("album", "published"), true);
  assert.equal(isPublishedAlbum("album", "draft"), false);
  assert.equal(isPublishedAlbum("album", "archived"), false);
  assert.equal(isPublishedAlbum("article", "published"), false);

  assert.equal(
    isMediaPubliclyLinked([{ type: "album", status: "draft" }]),
    false,
  );
  assert.equal(
    isMediaPubliclyLinked([{ type: "album", status: "archived" }]),
    false,
  );
  assert.equal(isMediaPubliclyLinked([]), false);
  assert.equal(
    isMediaPubliclyLinked([
      { type: "album", status: "draft" },
      { type: "album", status: "published" },
    ]),
    true,
  );
});

test("public media cache expires after one minute so removed photos are rechecked", () => {
  assert.equal(PUBLIC_MEDIA_CACHE_CONTROL, "public, max-age=60");
  assert.equal(isMediaPubliclyLinked([]), false);
});
