import { createApp } from "@/app";
import { env } from "@/config/env.config";
import { prisma } from "@/lib/prisma";
import * as userRepository from "@/repositories/user.repository";
import "@/tests/integration.setup";
import { Client } from "pg";
import request, { type Response } from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAccessTokenCookie } from "../helpers/createAccessTokenCookie";
import { createTestUser } from "../helpers/createTestUser";

const setupDeletion = async (registered = true) => {
  const user = await createTestUser({ profileImage: "https://example.test/legacy.webp" });
  const imageKey = registered ? `profiles/${user.id}/old` : null;
  await prisma.user.update({ where: { id: user.id }, data: { imageKey } });
  const remove = () =>
    request(createApp())
      .delete("/users/me/profile-image")
      .set("Origin", env.frontendOrigin)
      .set("Cookie", createAccessTokenCookie(user.id));
  const readUser = () => prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  return { user, imageKey, remove, readUser };
};

describe("DELETE /users/me/profile-image", () => {
  it.each([true, false])(
    "clears only the current user's image key (registered=%s)",
    async (registered) => {
      const { user, remove, readUser } = await setupDeletion(registered);
      const other = await createTestUser({ username: "other", imageKey: "profiles/other/current" });

      const response = await remove().expect(204);
      expect(response.text).toBe("");
      expect(await readUser()).toMatchObject({ imageKey: null, profileImage: user.profileImage });
      expect(await prisma.user.findUniqueOrThrow({ where: { id: other.id } })).toEqual(other);
      await remove().expect(204);
    },
  );

  it.each([undefined, "accessToken=invalid"])(
    "rejects unauthenticated deletion (%s)",
    async (cookie) => {
      const { imageKey, readUser } = await setupDeletion();
      const pending = request(createApp())
        .delete("/users/me/profile-image")
        .set("Origin", env.frontendOrigin);
      if (cookie) pending.set("Cookie", cookie);
      await pending.expect(401);
      expect((await readUser()).imageKey).toBe(imageKey);
    },
  );

  it.each(["rejected", "unknown"] as const)(
    "returns 500 when the DB result is %s",
    async (outcome) => {
      const { imageKey, remove, readUser } = await setupDeletion();
      const update = vi.spyOn(userRepository, "updateUserProfileImage");
      const error = new Error("DB update failed");
      if (outcome === "rejected") update.mockResolvedValueOnce({ rejection: error });
      else update.mockRejectedValueOnce(error);
      try {
        await remove().expect(500);
        expect((await readUser()).imageKey).toBe(imageKey);
      } finally {
        update.mockRestore();
      }
    },
  );

  it("waits for the row lock before clearing the current key", async () => {
    const { user, imageKey, remove, readUser } = await setupDeletion();
    const locker = new Client({ connectionString: env.dbURL });
    await locker.connect();
    let pending: Promise<Response> | undefined;
    try {
      await locker.query("BEGIN");
      await locker.query('SELECT id FROM "User" WHERE id = $1 FOR UPDATE', [user.id]);
      pending = remove().then((response) => response);
      await expect
        .poll(
          async () => {
            await locker.query("SELECT pg_stat_clear_snapshot()");
            const result = await locker.query<{ waiting: number }>(
              "SELECT count(*)::int AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
            );
            return result.rows[0]?.waiting;
          },
          { timeout: 2000 },
        )
        .toBe(1);
      expect((await readUser()).imageKey).toBe(imageKey);
      await locker.query('UPDATE "User" SET "imageKey" = $1 WHERE id = $2', [
        `profiles/${user.id}/replacement`,
        user.id,
      ]);
      await locker.query("COMMIT");
      expect((await pending).status).toBe(204);
      expect((await readUser()).imageKey).toBeNull();
    } finally {
      await locker.query("ROLLBACK");
      await locker.end();
      await pending;
    }
  });
});
