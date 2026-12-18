import { createApp } from "@/app";
import { env } from "@/config/env.config";
import { createCloudfrontSignedUrl } from "@/lib/cloudfront";
import { prisma } from "@/lib/prisma";
import * as userRepository from "@/repositories/user.repository";
import "@/tests/integration.setup";
import type { RegisterProfileImageResponseBody } from "@/types/api.types";
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/client";
import {
  DeleteObjectCommand,
  type DeleteObjectCommandInput,
  GetObjectCommand,
  PutObjectCommand,
  type PutObjectCommandInput,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/cloudfront-signer";
import { mockClient } from "aws-sdk-client-mock";
import { randomUUID } from "crypto";
import { Client } from "pg";
import sharp, { type Sharp } from "sharp";
import request, { type Response } from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAccessTokenCookie } from "../helpers/createAccessTokenCookie";
import { createTestUser } from "../helpers/createTestUser";
import { getBody } from "../helpers/getBody";

vi.mock("@/lib/cloudfront", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cloudfront")>()),
  createCloudfrontSignedUrl: vi.fn(),
}));
vi.mock("@aws-sdk/cloudfront-signer", () => ({ getSignedUrl: vi.fn() }));

const s3Mock = mockClient(S3Client);

const createSignal = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

const waitForDatabaseLocks = (observer: Client, count: number) =>
  expect
    .poll(
      async () => {
        // The observer's transaction holds the row lock, so refresh its statistics snapshot.
        await observer.query("SELECT pg_stat_clear_snapshot()");
        const result = await observer.query<{ waiting: number }>(`
          SELECT count(*)::int AS waiting
          FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
        `);
        return result.rows[0]?.waiting;
      },
      { timeout: 2_000 },
    )
    .toBe(count);

const variantKeys = (prefix: string): [string, string] => [
  `${prefix}/detail.webp`,
  `${prefix}/thumbnail.webp`,
];
const signedThumbnailUrl = (prefix: string) =>
  `https://${env.cloudfrontDomain}/${prefix}/thumbnail.webp?Signature=test`;
const writtenKeys = () =>
  s3Mock
    .commandCalls(PutObjectCommand)
    .map(({ args: [command] }) => command.input.Key!)
    .sort();
const deletedKeys = () =>
  s3Mock
    .commandCalls(DeleteObjectCommand)
    .map(({ args: [command] }) => command.input.Key!)
    .sort();

describe("PUT /users/me/profile-image", () => {
  beforeEach(() => {
    s3Mock.reset();
    vi.mocked(createCloudfrontSignedUrl).mockReset();
  });

  afterAll(() => {
    s3Mock.restore();
  });

  const setupRegistration = async (initiallyRegistered = false) => {
    const profileImage = "https://example.test/legacy-profile.png";
    const user = await createTestUser({ profileImage });
    const previousKey = initiallyRegistered ? `profiles/${user.id}/legacy/attempt` : null;
    if (previousKey) {
      await prisma.user.update({ where: { id: user.id }, data: { imageKey: previousKey } });
    }
    const image = await sharp({
      create: { width: 256, height: 192, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer();
    s3Mock.on(PutObjectCommand).resolves({});
    s3Mock.on(DeleteObjectCommand).resolves({});
    vi.mocked(createCloudfrontSignedUrl).mockImplementation((key) =>
      Promise.resolve(`https://${env.cloudfrontDomain}/${key}?Signature=test`),
    );

    const app = createApp();
    const put = () =>
      request(app)
        .put("/users/me/profile-image")
        .set("Origin", env.frontendOrigin)
        .set("Cookie", createAccessTokenCookie(user.id));
    const register = (cropX = "0") =>
      put()
        .field("cropX", cropX)
        .field("cropY", "0")
        .field("cropSize", "128")
        .attach("image", image, "profile.png");
    const getProfileImage = () =>
      prisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { imageKey: true, profileImage: true },
      });
    return { userId: user.id, previousKey, profileImage, put, register, getProfileImage };
  };

  describe("multipart registration", () => {
    it("rejects an otherwise valid legacy JSON registration without accessing S3", async () => {
      const { userId, put, getProfileImage } = await setupRegistration();
      const priorProfile = await getProfileImage();

      await put()
        .send({
          objectKey: `uploads/${userId}/${randomUUID()}`,
          crop: { x: 0, y: 0, width: 128, height: 128 },
        })
        .expect(400, {
          error: { message: "Invalid image request", code: "INVALID_IMAGE_REQUEST" },
        });

      expect(s3Mock.calls()).toHaveLength(0);
      expect(await getProfileImage()).toEqual(priorProfile);
    });

    it("rejects an out-of-bounds crop without replacing the stored image", async () => {
      const { register, getProfileImage } = await setupRegistration(true);
      const priorProfile = await getProfileImage();

      await register("129").expect(400, {
        error: { message: "Crop is outside the image bounds", code: "INVALID_IMAGE_REQUEST" },
      });

      expect(s3Mock.calls()).toHaveLength(0);
      expect(await getProfileImage()).toEqual(priorProfile);
    });

    it.each([
      { initiallyRegistered: false, status: 201 },
      { initiallyRegistered: true, status: 200 },
    ])(
      "stores both WebPs and returns only a signed thumbnail with $status",
      async ({ initiallyRegistered, status }) => {
        const { userId, previousKey, profileImage, register, getProfileImage } =
          await setupRegistration(initiallyRegistered);

        const response = await register().expect(status);
        const { imageKey, profileImage: legacyImage } = await getProfileImage();
        expect.assert(imageKey);
        expect(imageKey).toMatch(new RegExp(`^profiles/${userId}/[0-9a-f-]{36}$`));
        expect(legacyImage).toBe(profileImage);
        expect(writtenKeys()).toEqual(variantKeys(imageKey));
        expect(deletedKeys()).toEqual(previousKey ? variantKeys(previousKey) : []);
        expect(s3Mock.commandCalls(GetObjectCommand)).toHaveLength(0);

        const signer = vi.mocked(createCloudfrontSignedUrl);
        expect(signer).toHaveBeenCalledExactlyOnceWith(`${imageKey}/thumbnail.webp`);
        expect(getBody<RegisterProfileImageResponseBody>(response)).toEqual({
          thumbnailUrl: signedThumbnailUrl(imageKey),
        });
        for (const {
          args: [command],
        } of s3Mock.commandCalls(PutObjectCommand)) {
          const { Body, Bucket, Key, ContentType } = command.input;
          expect(Bucket).toBe(env.s3Bucket);
          expect(ContentType).toBe("image/webp");
          expect.assert(Buffer.isBuffer(Body));
          const thumbnail = Key?.endsWith("/thumbnail.webp");
          expect(await sharp(Body).metadata()).toMatchObject({
            format: "webp",
            width: thumbnail ? 128 : 256,
            height: thumbnail ? 128 : 192,
          });
        }
      },
    );

    it("serializes the first-registration decision when both requests reach a locked user row", async () => {
      const { userId, register, getProfileImage } = await setupRegistration();
      const locker = new Client({ connectionString: env.dbURL });
      await locker.connect();
      let requests: Promise<Response[]> | undefined;
      try {
        await locker.query("BEGIN");
        await locker.query('SELECT id FROM "User" WHERE id = $1 FOR UPDATE', [userId]);
        requests = Promise.all([register(), register()]);
        await waitForDatabaseLocks(locker, 2);
        expect(writtenKeys()).toHaveLength(4);
        expect(vi.mocked(createCloudfrontSignedUrl)).not.toHaveBeenCalled();
      } finally {
        await locker.query("ROLLBACK");
        await locker.end();
        await requests;
      }

      const responses = await requests;
      expect.assert(responses);
      expect(responses.map(({ status }) => status).sort()).toEqual([200, 201]);
      const { imageKey } = await getProfileImage();
      expect.assert(imageKey);
      const [first, replacement] = [
        responses.find(({ status }) => status === 201)!,
        responses.find(({ status }) => status === 200)!,
      ];
      const finalUrl = signedThumbnailUrl(imageKey);
      expect(getBody<RegisterProfileImageResponseBody>(replacement).thumbnailUrl).toBe(finalUrl);
      expect(getBody<RegisterProfileImageResponseBody>(first).thumbnailUrl).not.toBe(finalUrl);
      expect(new Set(writtenKeys()).size).toBe(4);
      const firstUrl = getBody<RegisterProfileImageResponseBody>(first).thumbnailUrl;
      const firstKey = new URL(firstUrl).pathname.slice(1, -"/thumbnail.webp".length);
      expect(deletedKeys()).toEqual(variantKeys(firstKey));
    });

    it("waits for the other write before cleaning up a partial storage failure", async () => {
      const { previousKey, register, getProfileImage } = await setupRegistration(true);
      const detailWriting = createSignal();
      const finishDetailWrite = createSignal();
      s3Mock.on(PutObjectCommand).callsFake(async ({ Key }: PutObjectCommandInput) => {
        if (Key?.endsWith("/thumbnail.webp")) throw new Error("S3 thumbnail write failed");
        detailWriting.resolve();
        await finishDetailWrite.promise;
        return {};
      });

      const pending = register().then((response) => response);
      try {
        await Promise.race([detailWriting.promise, pending]);
        expect(writtenKeys()).toHaveLength(2);
        expect(deletedKeys()).toEqual([]);
        expect((await getProfileImage()).imageKey).toBe(previousKey);
      } finally {
        finishDetailWrite.resolve();
        await pending;
      }

      expect((await pending).status).toBe(500);
      expect(deletedKeys()).toEqual(writtenKeys());
      expect((await getProfileImage()).imageKey).toBe(previousKey);
      expect(vi.mocked(createCloudfrontSignedUrl)).not.toHaveBeenCalled();
    });

    it("deletes both new images when PostgreSQL rejects the update", async () => {
      const { previousKey, register, getProfileImage } = await setupRegistration(true);
      await prisma.$executeRaw`ALTER TABLE "User" ADD CONSTRAINT "test_reject_profile_update" CHECK (false) NOT VALID`;
      try {
        await register().expect(500);

        expect(writtenKeys()).toHaveLength(2);
        expect(deletedKeys()).toEqual(writtenKeys());
        expect((await getProfileImage()).imageKey).toBe(previousKey);
        expect(vi.mocked(createCloudfrontSignedUrl)).not.toHaveBeenCalled();
      } finally {
        await prisma.$executeRaw`ALTER TABLE "User" DROP CONSTRAINT "test_reject_profile_update"`;
      }
    });

    it("cleans up both images when the authenticated user's row is gone", async () => {
      const { userId, register } = await setupRegistration();
      await prisma.user.delete({ where: { id: userId } });

      await register().expect(500);

      expect(writtenKeys()).toHaveLength(2);
      expect(deletedKeys()).toEqual(writtenKeys());
      expect(vi.mocked(createCloudfrontSignedUrl)).not.toHaveBeenCalled();
    });

    it.each([
      { outcome: "COMMIT", initiallyRegistered: false },
      { outcome: "ROLLBACK", initiallyRegistered: false },
      { outcome: "COMMIT", initiallyRegistered: true },
      { outcome: "ROLLBACK", initiallyRegistered: true },
    ] as const)(
      "preserves files after an unknown DB result ($outcome, previously registered=$initiallyRegistered)",
      async ({ outcome, initiallyRegistered }) => {
        const { previousKey, register, getProfileImage } =
          await setupRegistration(initiallyRegistered);
        const previousConnection = new Client({ connectionString: env.dbURL });
        await previousConnection.connect();
        const error = new PrismaClientKnownRequestError("DB update response lost", {
          code: "P1017",
          clientVersion: "test",
        });
        let uncertainPrefix: string | undefined;
        const logError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const update = vi.spyOn(userRepository, "updateUserProfileImage");
        // Inject a lost response after a real write without changing its commit outcome.
        update.mockImplementationOnce(async (userId, imageKey) => {
          const result = await previousConnection.query(
            'UPDATE "User" SET "imageKey" = $1 WHERE id = $2',
            [imageKey, userId],
          );
          expect(result.rowCount).toBe(1);
          expect.assert(imageKey !== null);
          uncertainPrefix = imageKey;
          throw error;
        });
        try {
          await previousConnection.query("BEGIN");
          await register().expect(500);
          expect.assert(uncertainPrefix);
          expect(writtenKeys()).toEqual(variantKeys(uncertainPrefix));
          expect(deletedKeys()).toEqual([]);
          expect(vi.mocked(createCloudfrontSignedUrl)).not.toHaveBeenCalled();

          const retry = register()
            .expect(outcome === "COMMIT" || initiallyRegistered ? 200 : 201)
            .then((response) => response);
          try {
            await waitForDatabaseLocks(previousConnection, 1);
            expect(new Set(writtenKeys()).size).toBe(4);
          } finally {
            await previousConnection.query(outcome);
            await retry;
          }

          const { imageKey } = await getProfileImage();
          expect.assert(imageKey);
          expect(imageKey).not.toBe(uncertainPrefix);
          expect(writtenKeys()).toEqual(
            [...variantKeys(uncertainPrefix), ...variantKeys(imageKey)].sort(),
          );
          const supersededKey = outcome === "COMMIT" ? uncertainPrefix : previousKey;
          expect(deletedKeys()).toEqual(supersededKey ? variantKeys(supersededKey) : []);
        } finally {
          update.mockRestore();
          logError.mockRestore();
          await previousConnection.end();
        }
      },
    );

    it.each([false, true])(
      "retains the committed key and files when signing fails (previously registered=%s)",
      async (initiallyRegistered) => {
        const { previousKey, register, getProfileImage } =
          await setupRegistration(initiallyRegistered);
        const signer = vi.mocked(createCloudfrontSignedUrl);
        signer.mockImplementationOnce(async (thumbnailKey) => {
          expect.assert(thumbnailKey.endsWith("/thumbnail.webp"));
          const committedKey = thumbnailKey.slice(0, -"/thumbnail.webp".length);
          expect((await getProfileImage()).imageKey).toBe(committedKey);
          throw new Error("Signing failed");
        });

        await register().expect(500);

        const { imageKey } = await getProfileImage();
        expect.assert(imageKey);
        expect(writtenKeys()).toEqual(variantKeys(imageKey));
        expect(deletedKeys()).toEqual(previousKey ? variantKeys(previousKey) : []);
        await register().expect(200);
      },
    );

    it.each(["thumbnail.webp", "detail.webp", "both"])(
      "keeps the replacement successful when old object deletion fails (%s)",
      async (failedVariant) => {
        const { previousKey, register, getProfileImage } = await setupRegistration(true);
        expect.assert(previousKey);
        const logError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const committedKeysAtDeletion: (string | null)[] = [];
        s3Mock.on(DeleteObjectCommand).callsFake(async ({ Key }: DeleteObjectCommandInput) => {
          const { imageKey } = await getProfileImage();
          committedKeysAtDeletion.push(imageKey);
          if (failedVariant === "both" || Key?.endsWith(failedVariant)) {
            throw new Error("S3 deletion failed");
          }
          return {};
        });

        try {
          const response = await register().expect(200);
          const { imageKey } = await getProfileImage();
          expect.assert(imageKey && imageKey !== previousKey);
          expect(committedKeysAtDeletion).toEqual([imageKey, imageKey]);
          expect(writtenKeys()).toEqual(variantKeys(imageKey));
          expect(deletedKeys()).toEqual(variantKeys(previousKey));
          expect(getBody<RegisterProfileImageResponseBody>(response)).toEqual({
            thumbnailUrl: signedThumbnailUrl(imageKey),
          });
        } finally {
          logError.mockRestore();
        }
      },
    );

    it("keeps the successful files when an earlier attempt's S3 write and delete arrive late", async () => {
      const { register, getProfileImage } = await setupRegistration();
      const stored = new Map<string, unknown>();
      const lateOperations: (() => void)[] = [];
      let firstAttempt = true;
      const logError = vi.spyOn(console, "error").mockImplementation(() => undefined);
      s3Mock.on(PutObjectCommand).callsFake(({ Key, Body }: PutObjectCommandInput) => {
        expect.assert(Key);
        if (firstAttempt && Key.endsWith("/detail.webp")) {
          lateOperations.push(() => {
            stored.set(Key, Body);
          });
          throw new Error("S3 write response lost");
        }
        stored.set(Key, Body);
        return {};
      });
      s3Mock.on(DeleteObjectCommand).callsFake(({ Key }: DeleteObjectCommandInput) => {
        expect.assert(Key);
        if (firstAttempt && Key.endsWith("/thumbnail.webp")) {
          lateOperations.push(() => {
            stored.delete(Key);
          });
          throw new Error("S3 delete response lost");
        }
        stored.delete(Key);
        return {};
      });

      try {
        await register().expect(500);
        const earlierKeys = writtenKeys();
        expect(deletedKeys()).toEqual(earlierKeys);
        expect(lateOperations).toHaveLength(2);
        s3Mock.resetHistory();

        firstAttempt = false;
        await register().expect(201);
        const { imageKey } = await getProfileImage();
        expect.assert(imageKey);
        const activeKeys = variantKeys(imageKey);
        expect(writtenKeys()).toEqual(activeKeys);
        expect(earlierKeys.some((key) => activeKeys.includes(key))).toBe(false);
        const registeredFiles = activeKeys.map((key) => stored.get(key));
        expect(registeredFiles.every((file) => Buffer.isBuffer(file))).toBe(true);

        lateOperations.forEach((apply) => apply());

        expect(activeKeys.map((key) => stored.get(key))).toEqual(registeredFiles);
        expect(deletedKeys()).toEqual([]);
        expect((await getProfileImage()).imageKey).toBe(imageKey);
      } finally {
        logError.mockRestore();
      }
    });

    it("has no open DB transaction while processing, writing to S3, or signing", async () => {
      const { register } = await setupRegistration();
      const observer = new Client({ connectionString: env.dbURL });
      await observer.connect();

      const stages = new Set<string>();
      const observe = async (stage: string) => {
        const {
          rows: [row],
        } = await observer.query<{ open: boolean }>(`
          SELECT EXISTS (
            SELECT FROM pg_stat_activity
            WHERE datname = current_database() AND usename = current_user
              AND backend_type = 'client backend' AND pid <> pg_backend_pid() AND xact_start IS NOT NULL
          ) AS open
        `);
        expect(row?.open).toBe(false);
        stages.add(stage);
      };
      const sharpPrototype = Object.getPrototypeOf(sharp()) as Sharp;
      const metadata = vi.spyOn(sharpPrototype, "metadata").mockImplementationOnce(async function (
        this: Sharp,
      ) {
        await observe("sharp");
        return this.metadata();
      });
      s3Mock.on(PutObjectCommand).callsFake(async () => {
        await observe("put");
        return {};
      });
      vi.mocked(createCloudfrontSignedUrl).mockImplementation(async (key) => {
        await observe("sign");
        return `https://${env.cloudfrontDomain}/${key}?Signature=test`;
      });

      try {
        await register().expect(201);
        expect(stages).toEqual(new Set(["sharp", "put", "sign"]));
      } finally {
        metadata.mockRestore();
        await observer.end();
      }
    });
  });

  describe("Signed URL cache", () => {
    const useSignedUrlCache = async () => {
      const actual = await vi.importActual<typeof import("@/lib/cloudfront")>("@/lib/cloudfront");
      vi.mocked(createCloudfrontSignedUrl).mockImplementation(actual.createCloudfrontSignedUrl);
      let signature = 0;
      vi.mocked(getSignedUrl)
        .mockReset()
        .mockImplementation(({ url }) => {
          return `${url}?Signature=${++signature}`;
        });
      return actual.createCloudfrontSignedUrl;
    };

    it("reuses the registered thumbnail URL on subsequent lookup", async () => {
      const { register, getProfileImage } = await setupRegistration();
      const lookup = await useSignedUrlCache();

      const response = await register().expect(201);
      const { imageKey } = await getProfileImage();
      expect.assert(imageKey);
      expect(await lookup(`${imageKey}/thumbnail.webp`)).toBe(
        getBody<RegisterProfileImageResponseBody>(response).thumbnailUrl,
      );
      expect(getSignedUrl).toHaveBeenCalledOnce();
    });

    it.each([false, true])(
      "replaces both old cache entries and caches the new thumbnail (S3 deletion fails=%s)",
      async (deletionFails) => {
        const { previousKey, register, getProfileImage } = await setupRegistration(true);
        expect.assert(previousKey);
        const lookup = await useSignedUrlCache();
        const oldKeys = variantKeys(previousKey);
        const oldUrls = await Promise.all(oldKeys.map(lookup));
        const unrelatedKey = `profiles/unrelated/${randomUUID()}/thumbnail.webp`;
        const unrelatedUrl = await lookup(unrelatedKey);
        if (deletionFails) s3Mock.on(DeleteObjectCommand).rejects(new Error("Deletion failed"));
        const logError = vi.spyOn(console, "error").mockImplementation(() => undefined);

        try {
          const response = await register().expect(200);
          const { imageKey } = await getProfileImage();
          expect.assert(imageKey && imageKey !== previousKey);
          expect(await lookup(`${imageKey}/thumbnail.webp`)).toBe(
            getBody<RegisterProfileImageResponseBody>(response).thumbnailUrl,
          );
          expect(await lookup(unrelatedKey)).toBe(unrelatedUrl);
          expect(getSignedUrl).toHaveBeenCalledTimes(4);

          for (const [index, key] of oldKeys.entries()) {
            expect(await lookup(key)).not.toBe(oldUrls[index]);
          }
          expect(getSignedUrl).toHaveBeenCalledTimes(6);
        } finally {
          logError.mockRestore();
        }
      },
    );

    it.each(["S3", "DB rejection", "DB unknown"] as const)(
      "preserves both old cache entries when the replacement fails before confirmed commit (%s)",
      async (failure) => {
        const { previousKey, register } = await setupRegistration(true);
        expect.assert(previousKey);
        const lookup = await useSignedUrlCache();
        const oldKeys = variantKeys(previousKey);
        const oldUrls = await Promise.all(oldKeys.map(lookup));
        const update = vi.spyOn(userRepository, "updateUserProfileImage");
        const logError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const error = new Error("Replacement failed");
        if (failure === "S3") s3Mock.on(PutObjectCommand).rejects(error);
        if (failure === "DB rejection") update.mockResolvedValueOnce({ rejection: error });
        if (failure === "DB unknown") update.mockRejectedValueOnce(error);

        try {
          await register().expect(500);
          expect(await Promise.all(oldKeys.map(lookup))).toEqual(oldUrls);
          expect(getSignedUrl).toHaveBeenCalledTimes(2);
        } finally {
          update.mockRestore();
          logError.mockRestore();
        }
      },
    );

    it("evicts both old URLs even when signing fails after the committed replacement", async () => {
      const { previousKey, register, getProfileImage } = await setupRegistration(true);
      expect.assert(previousKey);
      const lookup = await useSignedUrlCache();
      const oldKeys = variantKeys(previousKey);
      const oldUrls = await Promise.all(oldKeys.map(lookup));
      vi.mocked(getSignedUrl).mockImplementationOnce(() => {
        throw new Error("Signing failed");
      });

      await register().expect(500);
      const { imageKey } = await getProfileImage();
      expect.assert(imageKey && imageKey !== previousKey);
      for (const [index, key] of oldKeys.entries()) {
        expect(await lookup(key)).not.toBe(oldUrls[index]);
      }
      expect(getSignedUrl).toHaveBeenCalledTimes(5);
    });
  });
});
