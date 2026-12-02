import { createApp } from "@/app";
import { env } from "@/config/env.config";
import { createCloudfrontSignedUrl } from "@/lib/cloudfront";
import { prisma } from "@/lib/prisma";
import "@/tests/integration.setup";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { sdkStreamMixin } from "@smithy/util-stream";
import { mockClient } from "aws-sdk-client-mock";
import { randomUUID } from "crypto";
import sharp from "sharp";
import { Readable } from "stream";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAccessTokenCookie } from "../helpers/createAccessTokenCookie";
import { createTestUser } from "../helpers/createTestUser";

vi.mock("@/lib/cloudfront", () => ({
  createCloudfrontSignedUrl: vi.fn(),
}));

const s3Mock = mockClient(S3Client);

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
    const objectKeys = {
      original: `uploads/${user.id}/${uuid}`,
      thumbnail: `profiles/${user.id}/${uuid}/thumbnail.webp`,
      detail: `profiles/${user.id}/${uuid}/detail.webp`,
    };
    vi.mocked(createCloudfrontSignedUrl).mockImplementation((objectKey) =>
      Promise.resolve(`https://${env.cloudfrontDomain}/${objectKey}?Signature=test`),
    );

    // act
    const { body } = await request(createApp())
      .put("/users/me/profile-image")
      .set("Origin", env.frontendOrigin)
      .set("Cookie", accessCookie)
      .send({
        objectKey: objectKeys.original,
        crop: {
          x: 0,
          y: 0,
          width: 256,
          height: 256,
        },
      })
      .expect(200);

    // assert
    // response
    expect(body).toEqual({
      thumbnailUrl: `https://${env.cloudfrontDomain}/${objectKeys.thumbnail}?Signature=test`,
      detailUrl: `https://${env.cloudfrontDomain}/${objectKeys.detail}?Signature=test`,
    });
    // s3 calls
    expect(
      s3Mock.commandCalls(GetObjectCommand, { Key: objectKeys.original, Bucket: env.s3Bucket }),
    ).toHaveLength(1);
    const putThumbnailCall = s3Mock.commandCalls(PutObjectCommand, {
      Key: objectKeys.thumbnail,
      Bucket: env.s3Bucket,
    });
    const putDetailCall = s3Mock.commandCalls(PutObjectCommand, {
      Key: objectKeys.detail,
      Bucket: env.s3Bucket,
    });
    expect(putThumbnailCall).toHaveLength(1);
    expect(putDetailCall).toHaveLength(1);
    expect(
      s3Mock.commandCalls(DeleteObjectCommand, { Key: objectKeys.original, Bucket: env.s3Bucket }),
    ).toHaveLength(1);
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
    // db
    const { profileImageKey, profileImageVersion } = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { profileImageKey: true, profileImageVersion: true },
    });
    expect(profileImageKey).toBe(`profiles/${user.id}/${uuid}`);
    expect(profileImageVersion).toBe(1);
  });
});
