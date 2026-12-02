import { createApp } from "@/app";
import { env } from "@/config/env.config";
import { createCloudfrontSignedUrl } from "@/lib/cloudfront";
import { prisma } from "@/lib/prisma";
import * as userRepository from "@/repositories/user.repository";
import "@/tests/integration.setup";
import type { UploadProfileImageResponseBody } from "@/types/api.types";
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/client";
import {
  DeleteObjectCommand,
  type DeleteObjectCommandInput,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  type PutObjectCommandInput,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { sdkStreamMixin } from "@smithy/util-stream";
import { mockClient } from "aws-sdk-client-mock";
import { randomUUID } from "crypto";
import { Client } from "pg";
import sharp, { type Sharp } from "sharp";
import { Readable } from "stream";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAccessTokenCookie } from "../helpers/createAccessTokenCookie";
import { createTestUser } from "../helpers/createTestUser";
import { getBody } from "../helpers/getBody";

vi.mock("@/lib/cloudfront", () => ({
  createCloudfrontSignedUrl: vi.fn(),
}));

const s3Mock = mockClient(S3Client);

const createSignal = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

const variantKeys = (prefix: string): [string, string] => [
  `${prefix}/detail.webp`,
  `${prefix}/thumbnail.webp`,
];
const signedUrls = (prefix: string) => ({
  thumbnailUrl: `https://${env.cloudfrontDomain}/${prefix}/thumbnail.webp?Signature=test`,
  detailUrl: `https://${env.cloudfrontDomain}/${prefix}/detail.webp?Signature=test`,
});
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

  it("registers a profile image and returns signed URLs", async () => {
    // arrange
    // user
    const user = await createTestUser();
    const accessCookie = createAccessTokenCookie(user.id);
    // image
    const imageBuffer = await sharp({
      create: { width: 512, height: 384, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer();
    const stream = Readable.from(imageBuffer);
    const sdkStream = sdkStreamMixin(stream);
    s3Mock
      .on(GetObjectCommand)
      .resolves({ Body: sdkStream, ContentLength: imageBuffer.length, ContentType: "image/png" })
      .on(PutObjectCommand)
      .resolves({})
      .on(DeleteObjectCommand)
      .resolves({});
    // signed url
    const uuid = randomUUID();
    const originalKey = `uploads/${user.id}/${uuid}`;
    vi.mocked(createCloudfrontSignedUrl).mockImplementation((objectKey) =>
      Promise.resolve(`https://${env.cloudfrontDomain}/${objectKey}?Signature=test`),
    );

    // act
    const { body } = await request(createApp())
      .put("/users/me/profile-image")
      .set("Origin", env.frontendOrigin)
      .set("Cookie", accessCookie)
      .send({
        objectKey: originalKey,
        crop: {
          x: 0,
          y: 0,
          width: 256,
          height: 256,
        },
      })
      .expect(200);

    const { profileImageKey, profileImageVersion } = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { profileImageKey: true, profileImageVersion: true },
    });
    expect.assert(profileImageKey);
    expect(profileImageKey).toMatch(new RegExp(`^profiles/${user.id}/${uuid}/[^/]+$`));
    expect(profileImageVersion).toBe(1);
    expect(body).toEqual(signedUrls(profileImageKey));
    const [detailKey, thumbnailKey] = variantKeys(profileImageKey);
    // s3 calls
    expect(
      s3Mock.commandCalls(GetObjectCommand, { Key: originalKey, Bucket: env.s3Bucket }),
    ).toHaveLength(1);
    const putThumbnailCall = s3Mock.commandCalls(PutObjectCommand, {
      Key: thumbnailKey,
      Bucket: env.s3Bucket,
    });
    const putDetailCall = s3Mock.commandCalls(PutObjectCommand, {
      Key: detailKey,
      Bucket: env.s3Bucket,
    });
    expect(putThumbnailCall).toHaveLength(1);
    expect(putDetailCall).toHaveLength(1);
    expect(deletedKeys()).toEqual([]);
    // image
    const { Body: thumbnailBody, ContentType: thumbnailContentType } =
      putThumbnailCall[0]!.args[0].input;
    expect.assert(Buffer.isBuffer(thumbnailBody));
    expect(await sharp(thumbnailBody).metadata()).toMatchObject({
      width: 128,
      height: 128,
      format: "webp",
    });
    expect(thumbnailContentType).toBe("image/webp");
    const { Body: detailBody, ContentType: detailContentType } = putDetailCall[0]!.args[0].input;
    expect.assert(Buffer.isBuffer(detailBody));
    expect(await sharp(detailBody).metadata()).toMatchObject({
      width: 512,
      height: 384,
      format: "webp",
    });
    expect(detailContentType).toBe("image/webp");
  });

  it("returns fresh signed URLs without reprocessing the currently registered UUID", async () => {
    const user = await createTestUser();
    const uuid = randomUUID();
    const body = {
      objectKey: `uploads/${user.id}/${uuid}`,
      crop: { x: 0, y: 0, width: 128, height: 128 },
    };
    const app = createApp();
    const accessCookie = createAccessTokenCookie(user.id);
    const register = () =>
      request(app)
        .put("/users/me/profile-image")
        .set("Origin", env.frontendOrigin)
        .set("Cookie", accessCookie)
        .send(body);
    const getProfileImage = () =>
      prisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { profileImageKey: true, profileImageVersion: true },
      });

    const image = await sharp({
      create: { width: 128, height: 128, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer();
    s3Mock
      .on(GetObjectCommand)
      .resolves({ Body: sdkStreamMixin(Readable.from(image)) })
      .on(PutObjectCommand)
      .resolves({})
      .on(DeleteObjectCommand)
      .resolves({});
    const signer = vi.mocked(createCloudfrontSignedUrl);
    signer.mockImplementation((key) =>
      Promise.resolve(`https://${env.cloudfrontDomain}/${key}?Signature=first`),
    );

    await register().expect(200);
    const registered = await getProfileImage();
    const imageKey = registered.profileImageKey;
    expect.assert(imageKey);

    s3Mock.reset();
    s3Mock
      .on(GetObjectCommand)
      .rejects(
        new NoSuchKey({ message: "The original expired", $metadata: { httpStatusCode: 404 } }),
      );
    signer.mockImplementation((key) =>
      Promise.resolve(`https://${env.cloudfrontDomain}/${key}?Signature=retry`),
    );

    const response = await register().expect(200);

    expect(getBody<UploadProfileImageResponseBody>(response)).toEqual({
      thumbnailUrl: `https://${env.cloudfrontDomain}/${imageKey}/thumbnail.webp?Signature=retry`,
      detailUrl: `https://${env.cloudfrontDomain}/${imageKey}/detail.webp?Signature=retry`,
    });
    expect(s3Mock.calls()).toHaveLength(0);
    expect(await getProfileImage()).toEqual(registered);
  });

  const setupRegistration = async (profileImageVersion = 3) => {
    const user = await createTestUser();
    const existingProfile = {
      profileImageKey: `profiles/${user.id}/${randomUUID()}/${randomUUID()}`,
      profileImageVersion,
    };
    await prisma.user.update({ where: { id: user.id }, data: existingProfile });
    const image = await sharp({
      create: { width: 128, height: 128, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer();
    const original = () => ({ Body: sdkStreamMixin(Readable.from(image)) });
    s3Mock.on(GetObjectCommand).callsFake(original);
    s3Mock.on(PutObjectCommand).resolves({});
    s3Mock.on(DeleteObjectCommand).resolves({});
    vi.mocked(createCloudfrontSignedUrl).mockImplementation((key) =>
      Promise.resolve(`https://${env.cloudfrontDomain}/${key}?Signature=test`),
    );

    const app = createApp();
    const createUpload = () => {
      const uuid = randomUUID();
      const originalKey = `uploads/${user.id}/${uuid}`;
      return {
        originalKey,
        imagePrefix: `profiles/${user.id}/${uuid}`,
        register: () =>
          request(app)
            .put("/users/me/profile-image")
            .set("Origin", env.frontendOrigin)
            .set("Cookie", createAccessTokenCookie(user.id))
            .send({ objectKey: originalKey, crop: { x: 0, y: 0, width: 128, height: 128 } }),
      };
    };
    const getProfileImage = () =>
      prisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { profileImageKey: true, profileImageVersion: true },
      });
    return { userId: user.id, existingProfile, createUpload, getProfileImage, original };
  };

  describe("overlapping registrations", () => {
    it.each([
      { sameUuid: true, failedCleanup: false, status: 200 },
      { sameUuid: false, failedCleanup: true, status: 409 },
    ])(
      "returns $status after losing the OCC update (same UUID: $sameUuid)",
      async ({ sameUuid, failedCleanup, status }) => {
        const { existingProfile, createUpload, getProfileImage } = await setupRegistration();
        const loser = createUpload();
        const winner = sameUuid ? loser : createUpload();
        const loserWriting = createSignal();
        const resumeLoser = createSignal();
        const deleteError = new Error("S3 could not delete the losing thumbnail");
        const logError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        let losingThumbnail: string | undefined;

        s3Mock.on(PutObjectCommand).callsFake(async ({ Key }: PutObjectCommandInput) => {
          if (Key?.endsWith("/thumbnail.webp") && !losingThumbnail) {
            losingThumbnail = Key;
            loserWriting.resolve();
            await resumeLoser.promise;
          }
          return {};
        });
        s3Mock.on(DeleteObjectCommand).callsFake(({ Key }: DeleteObjectCommandInput) => {
          if (failedCleanup && Key === losingThumbnail) throw deleteError;
          return {};
        });

        const first = loser.register().then((response) => response);
        try {
          await Promise.race([loserWriting.promise, first]);
          expect.assert(losingThumbnail);
          const winningResponse = await winner.register().expect(200);
          const current = await getProfileImage();
          expect.assert(current.profileImageKey);
          expect(current.profileImageVersion).toBe(existingProfile.profileImageVersion + 1);
          expect(current.profileImageKey.startsWith(`${winner.imagePrefix}/`)).toBe(true);
          const losingPrefix = losingThumbnail.replace(/\/thumbnail\.webp$/, "");
          expect(losingPrefix.startsWith(`${loser.imagePrefix}/`)).toBe(true);
          expect(losingPrefix).not.toBe(current.profileImageKey);

          resumeLoser.resolve();
          const losingResponse = await first;
          expect(losingResponse.status).toBe(status);
          if (sameUuid) {
            expect(getBody<UploadProfileImageResponseBody>(losingResponse)).toEqual(
              signedUrls(current.profileImageKey),
            );
            expect(getBody<UploadProfileImageResponseBody>(winningResponse)).toEqual(
              signedUrls(current.profileImageKey),
            );
          }
          expect(deletedKeys()).toEqual(variantKeys(losingPrefix));
          expect(await getProfileImage()).toEqual(current);
          if (failedCleanup) {
            expect(logError).toHaveBeenCalledWith(expect.any(String), losingThumbnail, deleteError);
          }
        } finally {
          resumeLoser.resolve();
          await first;
          logError.mockRestore();
        }
      },
    );

    it("returns the current UUID's URLs when the original disappears during lookup", async () => {
      const { userId, existingProfile, createUpload } = await setupRegistration();
      const upload = createUpload();
      const currentPrefix = `${upload.imagePrefix}/${randomUUID()}`;
      s3Mock.on(GetObjectCommand).callsFake(async () => {
        await prisma.user.update({
          where: { id: userId },
          data: {
            profileImageKey: currentPrefix,
            profileImageVersion: existingProfile.profileImageVersion + 1,
          },
        });
        throw new NoSuchKey({ message: "Original expired", $metadata: { httpStatusCode: 404 } });
      });

      const response = await upload.register().expect(200);

      expect(getBody<UploadProfileImageResponseBody>(response)).toEqual(signedUrls(currentPrefix));
      expect(writtenKeys()).toEqual([]);
      expect(deletedKeys()).toEqual([]);
    });
  });

  describe("registration failure recovery", () => {
    it("waits for the other write before cleaning up a partial storage failure", async () => {
      const { existingProfile, createUpload, getProfileImage } = await setupRegistration();
      const responsePending = createSignal();
      const finishDetailWrite = createSignal();
      s3Mock.on(PutObjectCommand).callsFake(async ({ Key }: PutObjectCommandInput) => {
        if (Key?.endsWith("/thumbnail.webp")) throw new Error("S3 thumbnail write failed");
        responsePending.resolve();
        await finishDetailWrite.promise;
        return {};
      });

      const registration = createUpload()
        .register()
        .then((response) => response);
      try {
        await Promise.race([responsePending.promise, registration]);
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(deletedKeys()).toEqual([]);
      } finally {
        finishDetailWrite.resolve();
        await registration;
      }

      expect((await registration).status).toBe(500);
      expect(deletedKeys()).toEqual(writtenKeys());
      expect(await getProfileImage()).toEqual(existingProfile);
    });

    it("deletes both new images when PostgreSQL rejects the version increment", async () => {
      const { existingProfile, createUpload, getProfileImage } =
        await setupRegistration(2_147_483_647);

      await createUpload().register().expect(500);

      expect(writtenKeys()).toHaveLength(2);
      expect(deletedKeys()).toEqual(writtenKeys());
      expect(await getProfileImage()).toEqual(existingProfile);
    });

    it.each(["COMMIT", "ROLLBACK"] as const)(
      "isolates a retry while the previous DB update is unresolved and later ends with %s",
      async (outcome) => {
        const { existingProfile, createUpload, getProfileImage } = await setupRegistration();
        const upload = createUpload();
        const previousConnection = new Client({ connectionString: env.dbURL });
        await previousConnection.connect();
        const error = new PrismaClientKnownRequestError("DB update response lost", {
          code: "P1017",
          clientVersion: "test",
        });
        let uncertainPrefix: string | undefined;
        const logError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const update = vi
          .spyOn(userRepository, "updateUserProfileImage")
          .mockImplementationOnce(async (userId, version, imageKey) => {
            const result = await previousConnection.query(
              `UPDATE "User" SET "profileImageKey" = $1, "profileImageVersion" = "profileImageVersion" + 1
               WHERE id = $2 AND "profileImageVersion" = $3`,
              [imageKey, userId, version],
            );
            expect(result.rowCount).toBe(1);
            uncertainPrefix = imageKey;
            throw error;
          });
        try {
          await previousConnection.query("BEGIN");
          await upload.register().expect(500);
          expect.assert(uncertainPrefix);
          expect(writtenKeys()).toEqual(variantKeys(uncertainPrefix));
          expect(deletedKeys()).toEqual([]);
          expect(logError).toHaveBeenCalledWith(
            "Profile image registration DB update result is unknown",
            expect.objectContaining({ originalObjectKey: upload.originalKey }),
            error,
          );

          s3Mock.resetHistory();
          const retryStored = createSignal();
          s3Mock.on(PutObjectCommand).callsFake(() => {
            if (writtenKeys().length === 2) retryStored.resolve();
            return {};
          });
          const retry = upload.register().then((response) => response);
          try {
            await Promise.race([retryStored.promise, retry]);
            expect(writtenKeys()).toHaveLength(2);
            expect(writtenKeys()).not.toEqual(variantKeys(uncertainPrefix));
          } finally {
            await previousConnection.query(outcome);
            await retry;
          }

          const current = await getProfileImage();
          expect.assert(current.profileImageKey);
          expect(current.profileImageVersion).toBe(existingProfile.profileImageVersion + 1);
          const response = await retry;
          expect(response.status).toBe(200);
          expect(getBody<UploadProfileImageResponseBody>(response)).toEqual(
            signedUrls(current.profileImageKey),
          );
          if (outcome === "COMMIT") {
            expect(current.profileImageKey).toBe(uncertainPrefix);
            expect(deletedKeys()).toEqual(writtenKeys());
          } else {
            expect(writtenKeys()).toEqual(variantKeys(current.profileImageKey));
            expect(deletedKeys()).toEqual([]);
          }
        } finally {
          update.mockRestore();
          logError.mockRestore();
          await previousConnection.end();
        }
      },
    );

    it("keeps the successful files when an earlier attempt's S3 write and delete arrive late", async () => {
      const { createUpload, getProfileImage } = await setupRegistration();
      const upload = createUpload();
      const stored = new Map<string, unknown>([[upload.originalKey, "original"]]);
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
        await upload.register().expect(500);
        const earlierKeys = writtenKeys();
        expect(deletedKeys()).toEqual(earlierKeys);
        expect(lateOperations).toHaveLength(2);
        s3Mock.resetHistory();

        firstAttempt = false;
        await upload.register().expect(200);
        const current = await getProfileImage();
        expect.assert(current.profileImageKey);
        const activeKeys = variantKeys(current.profileImageKey);
        expect(writtenKeys()).toEqual(activeKeys);
        expect(earlierKeys.some((key) => activeKeys.includes(key))).toBe(false);
        const registeredFiles = activeKeys.map((key) => stored.get(key));
        expect(registeredFiles.every((file) => Buffer.isBuffer(file))).toBe(true);

        lateOperations.forEach((apply) => apply());

        expect(activeKeys.map((key) => stored.get(key))).toEqual(registeredFiles);
        expect(stored.get(upload.originalKey)).toBe("original");
        expect(deletedKeys()).toEqual([]);
        expect(await getProfileImage()).toEqual(current);
      } finally {
        logError.mockRestore();
      }
    });

    it("has no open DB transaction during S3 calls or image processing", async () => {
      const { original, createUpload } = await setupRegistration();
      const observer = new Client({ connectionString: env.dbURL });
      await observer.connect();

      const stages = new Set<string>();
      const observe = async (stage: string) => {
        const {
          rows: [row],
        } = await observer.query<{ open: boolean }>(
          `SELECT EXISTS (
             SELECT FROM pg_stat_activity
             WHERE datname = current_database() AND usename = current_user
               AND backend_type = 'client backend' AND pid <> pg_backend_pid() AND xact_start IS NOT NULL
           ) AS open`,
        );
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
      s3Mock.on(GetObjectCommand).callsFake(async () => {
        await observe("get");
        return original();
      });
      s3Mock.on(PutObjectCommand).callsFake(async () => {
        await observe("put");
        return {};
      });

      try {
        await createUpload().register().expect(200);
        expect(stages).toEqual(new Set(["get", "sharp", "put"]));
      } finally {
        metadata.mockRestore();
        await observer.end();
      }
    });
  });

  describe("request validation and access control", () => {
    const crop = { x: 0, y: 0, width: 256, height: 256 };

    it.each([
      { reason: "the object key is missing", overrides: { objectKey: undefined } },
      { reason: "the object key has an invalid format", overrides: { objectKey: "invalid-key" } },
      { reason: "the crop is missing", overrides: { crop: undefined } },
      { reason: "crop.x is missing", overrides: { crop: { ...crop, x: undefined } } },
      { reason: "crop.y is missing", overrides: { crop: { ...crop, y: undefined } } },
      { reason: "crop.width is missing", overrides: { crop: { ...crop, width: undefined } } },
      { reason: "crop.height is missing", overrides: { crop: { ...crop, height: undefined } } },
      { reason: "crop.x is negative", overrides: { crop: { ...crop, x: -1 } } },
      { reason: "crop.y is negative", overrides: { crop: { ...crop, y: -1 } } },
      { reason: "a crop coordinate is fractional", overrides: { crop: { ...crop, x: 0.5 } } },
      {
        reason: "the crop size is fractional",
        overrides: { crop: { ...crop, width: 128.5, height: 128.5 } },
      },
      { reason: "the crop size is zero", overrides: { crop: { ...crop, width: 0, height: 0 } } },
      { reason: "the crop is not square", overrides: { crop: { ...crop, height: 128 } } },
    ])("returns 400 when $reason", async ({ overrides }) => {
      const user = await createTestUser();

      await request(createApp())
        .put("/users/me/profile-image")
        .set("Origin", env.frontendOrigin)
        .set("Cookie", createAccessTokenCookie(user.id))
        .send({ objectKey: `uploads/${user.id}/${randomUUID()}`, crop, ...overrides })
        .expect(400);
    });

    it("returns 401 when the access token cookie is missing", async () => {
      const user = await createTestUser();

      await request(createApp())
        .put("/users/me/profile-image")
        .set("Origin", env.frontendOrigin)
        .send({ objectKey: `uploads/${user.id}/${randomUUID()}`, crop })
        .expect(401);
    });

    it("returns 403 without accessing S3 when the object key belongs to another user", async () => {
      const user = await createTestUser();
      const owner = await createTestUser({ username: "image-owner" });

      await request(createApp())
        .put("/users/me/profile-image")
        .set("Origin", env.frontendOrigin)
        .set("Cookie", createAccessTokenCookie(user.id))
        .send({ objectKey: `uploads/${owner.id}/${randomUUID()}`, crop })
        .expect(403);

      expect(s3Mock.calls()).toHaveLength(0);
    });
  });

  describe("original lookup and image validation", () => {
    const crop = { x: 0, y: 0, width: 128, height: 128 };
    const createImage = (width: number, height: number) =>
      sharp({ create: { width, height, channels: 3, background: "#fff" } });
    let userId: number;
    let objectKey: string;
    let previousImageKey: string;

    beforeEach(async () => {
      const user = await createTestUser();
      userId = user.id;
      objectKey = `uploads/${userId}/${randomUUID()}`;
      previousImageKey = `profiles/${userId}/${randomUUID()}`;
      await prisma.user.update({
        where: { id: userId },
        data: { profileImageKey: previousImageKey, profileImageVersion: 1 },
      });
    });

    const register = (requestedCrop = crop) =>
      request(createApp())
        .put("/users/me/profile-image")
        .set("Origin", env.frontendOrigin)
        .set("Cookie", createAccessTokenCookie(userId))
        .send({ objectKey, crop: requestedCrop });

    const serveOriginal = (image: Buffer) => {
      s3Mock.on(GetObjectCommand).resolves({
        Body: sdkStreamMixin(Readable.from(image)),
        ContentType: "image/png",
      });
    };

    const expectProfileImageUnchanged = async () => {
      expect(s3Mock.commandCalls(PutObjectCommand)).toHaveLength(0);
      const profileImage = await prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { profileImageKey: true, profileImageVersion: true },
      });
      expect(profileImage).toEqual({ profileImageKey: previousImageKey, profileImageVersion: 1 });
    };

    it("returns 404 when S3 reports that the original does not exist", async () => {
      s3Mock.on(GetObjectCommand).rejects(
        new NoSuchKey({
          message: "The original does not exist",
          $metadata: { httpStatusCode: 404 },
        }),
      );

      await register().expect(404);

      expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(0);
      await expectProfileImageUnchanged();
    });

    it.each([
      {
        reason: "S3 access denial",
        error: new S3ServiceException({
          name: "AccessDenied",
          $fault: "client",
          $metadata: { httpStatusCode: 403 },
        }),
      },
      { reason: "an internal syntax error", error: new SyntaxError("Internal parser failed") },
    ])("keeps $reason as a server error", async ({ error }) => {
      s3Mock.on(GetObjectCommand).rejects(error);

      await register().expect(500, { error: { message: "Internal Server Error" } });

      expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(0);
      await expectProfileImageUnchanged();
    });

    it.each([
      { edge: "right", requestedCrop: { ...crop, x: 257, y: 0 } },
      { edge: "bottom", requestedCrop: { ...crop, x: 0, y: 385 } },
    ])(
      "returns 400 and retains the original when the crop crosses the $edge edge",
      async ({ requestedCrop }) => {
        const image = await createImage(512, 384)
          .withMetadata({ orientation: 6 })
          .jpeg()
          .toBuffer();
        serveOriginal(image);

        await register(requestedCrop).expect(400);

        expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(0);
        await expectProfileImageUnchanged();
      },
    );

    it.each([
      {
        reason: "the decoded format is unsupported",
        original: () => createImage(512, 384).gif().toBuffer(),
      },
      {
        reason: "the received bytes exceed 5 MB",
        original: () => createImage(1400, 1300).png({ compressionLevel: 0 }).toBuffer(),
      },
      {
        reason: "the pixel count exceeds 25,000,000",
        original: () => createImage(5001, 5000).png().toBuffer(),
      },
      {
        reason: "the pixels cannot be decoded from a JPEG with readable metadata",
        original: async () => (await createImage(512, 384).jpeg().toBuffer()).subarray(0, -100),
      },
    ])("returns 422 without deleting the original when $reason", async ({ original }) => {
      serveOriginal(await original());

      await register().expect(422);

      expect(deletedKeys()).toEqual([]);
      await expectProfileImageUnchanged();
    });
  });
});
