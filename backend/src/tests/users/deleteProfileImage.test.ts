import { createApp } from "@/app";
import { env } from "@/config/env.config";
import { createCloudfrontSignedUrl } from "@/lib/cloudfront";
import { prisma } from "@/lib/prisma";
import * as userRepository from "@/repositories/user.repository";
import "@/tests/integration.setup";
import { DeleteObjectCommand, type DeleteObjectCommandInput, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/cloudfront-signer";
import { mockClient } from "aws-sdk-client-mock";
import { Client } from "pg";
import request, { type Response } from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAccessTokenCookie } from "../helpers/createAccessTokenCookie";
import { createTestUser } from "../helpers/createTestUser";

vi.mock("@aws-sdk/cloudfront-signer", () => ({ getSignedUrl: vi.fn() }));

const s3Mock = mockClient(S3Client);
const deletedKeys = () =>
  s3Mock
    .commandCalls(DeleteObjectCommand)
    .map(({ args: [command] }) => command.input.Key)
    .sort();
const variantKeys = (prefix: string) => [`${prefix}/detail.webp`, `${prefix}/thumbnail.webp`];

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
  beforeEach(() => {
    s3Mock.reset();
    s3Mock.on(DeleteObjectCommand).resolves({});
    vi.mocked(getSignedUrl).mockReset();
    let signature = 0;
    vi.mocked(getSignedUrl).mockImplementation(({ url }) => `${url}?Signature=${++signature}`);
  });

  afterAll(() => s3Mock.restore());

  it.each([true, false])(
    "clears only the current user's image key (registered=%s)",
    async (registered) => {
      const { user, imageKey, remove, readUser } = await setupDeletion(registered);
      const other = await createTestUser({ username: "other", imageKey: "profiles/other/current" });

      const response = await remove().expect(204);
      expect(response.text).toBe("");
      expect(await readUser()).toMatchObject({ imageKey: null, profileImage: user.profileImage });
      expect(await prisma.user.findUniqueOrThrow({ where: { id: other.id } })).toEqual(other);
      await remove().expect(204);
      expect(deletedKeys()).toEqual(imageKey ? variantKeys(imageKey) : []);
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
      expect(deletedKeys()).toEqual([]);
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
      expect(deletedKeys()).toEqual(variantKeys(`profiles/${user.id}/replacement`));
    } finally {
      await locker.query("ROLLBACK");
      await locker.end();
      await pending;
    }
  });

  it.each(["none", "thumbnail", "detail", "both"] as const)(
    "cleans the previous variants and their cache after commit (S3 failure=%s)",
    async (failure) => {
      const { imageKey, remove, readUser } = await setupDeletion();
      expect.assert(imageKey);
      const keys = variantKeys(imageKey);
      const urls = await Promise.all(keys.map(createCloudfrontSignedUrl));
      const unrelated = `${imageKey}/unrelated/thumbnail.webp`;
      const unrelatedUrl = await createCloudfrontSignedUrl(unrelated);
      const logError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const imageKeysAtDeletion: (string | null)[] = [];
      s3Mock.on(DeleteObjectCommand).callsFake(async ({ Key }: DeleteObjectCommandInput) => {
        imageKeysAtDeletion.push((await readUser()).imageKey);
        if (failure === "both" || Key?.endsWith(`/${failure}.webp`)) {
          throw new Error("S3 delete failed");
        }
        return {};
      });
      try {
        await remove().expect(204);
        expect(deletedKeys()).toEqual(keys);
        expect(imageKeysAtDeletion).toEqual([null, null]);
        expect((await readUser()).imageKey).toBeNull();
        for (const [index, key] of keys.entries()) {
          expect(await createCloudfrontSignedUrl(key)).not.toBe(urls[index]);
        }
        expect(await createCloudfrontSignedUrl(unrelated)).toBe(unrelatedUrl);
        await remove().expect(204);
        expect(deletedKeys()).toEqual(keys);
      } finally {
        logError.mockRestore();
      }
    },
  );

  it.each(["rejected", "unknown rollback", "unknown commit"] as const)(
    "preserves objects and cached URLs when DB success is unconfirmed (%s)",
    async (outcome) => {
      const { user, imageKey, remove, readUser } = await setupDeletion();
      expect.assert(imageKey);
      const keys = variantKeys(imageKey);
      const urls = await Promise.all(keys.map(createCloudfrontSignedUrl));
      const update = vi.spyOn(userRepository, "updateUserProfileImage");
      const error = new Error("DB response lost");
      if (outcome === "rejected") update.mockResolvedValueOnce({ rejection: error });
      else
        update.mockImplementationOnce(async () => {
          if (outcome === "unknown commit") {
            await prisma.user.update({ where: { id: user.id }, data: { imageKey: null } });
          }
          throw error;
        });
      try {
        await remove().expect(500);
        expect((await readUser()).imageKey).toBe(outcome === "unknown commit" ? null : imageKey);
        expect(deletedKeys()).toEqual([]);
        expect(await Promise.all(keys.map(createCloudfrontSignedUrl))).toEqual(urls);
      } finally {
        update.mockRestore();
      }
    },
  );

  it("cleans the previous key only once across simultaneous deletes", async () => {
    const { imageKey, remove, readUser } = await setupDeletion();
    expect.assert(imageKey);
    await Promise.all([remove().expect(204), remove().expect(204)]);
    expect((await readUser()).imageKey).toBeNull();
    expect(deletedKeys()).toEqual(variantKeys(imageKey));
  });
});
