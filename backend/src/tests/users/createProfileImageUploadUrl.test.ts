import { createApp } from "@/app";
import { env } from "@/config/env.config";
import "@/tests/integration.setup";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAccessTokenCookie } from "../helpers/createAccessTokenCookie";
import { createTestUser } from "../helpers/createTestUser";

vi.mock("@aws-sdk/s3-request-presigner", async (importOriginal) => {
  const original = await importOriginal<typeof import("@aws-sdk/s3-request-presigner")>();
  return { ...original, getSignedUrl: vi.fn() };
});

describe("POST /users/me/profile-image/upload-url", () => {
  it("returns presigned upload url and object key", async () => {
    const user = await createTestUser();
    const accessCookie = createAccessTokenCookie(user.id);
    const presignedUrl = "https://presigned-upload-url";
    vi.mocked(getSignedUrl).mockResolvedValue(presignedUrl);

    const { body } = await request(createApp())
      .post("/users/me/profile-image/upload-url")
      .set("Origin", env.frontendOrigin)
      .set("Cookie", accessCookie)
      .send({ contentType: "image/png", size: 102400 })
      .expect(200);

    expect(body).toMatchObject({
      uploadUrl: presignedUrl,
      objectKey: expect.stringMatching(new RegExp(`^profiles/${user.id}/.+$`)),
    });
  });

  it("returns 401 when request is not authenticated", () => {
    return request(createApp())
      .post("/users/me/profile-image/upload-url")
      .set("Origin", env.frontendOrigin)
      .send({ contentType: "image/png", size: 102400 })
      .expect(401);
  });

  it.each([
    {
      case: "the content type is not provided",
      requestBody: { size: 102400 },
    },
    {
      case: "the content type is invalid",
      requestBody: { contentType: "invalid-MIME-type", size: 102400 },
    },
    {
      case: "the size of image is not provided",
      requestBody: { contentType: "image/jpeg" },
    },
    {
      case: "the size of image exceeds 5 MB",
      requestBody: { contentType: "image/jpeg", size: 5 * 1024 * 1024 + 1 },
    },
    {
      case: "the size of image is less than 1",
      requestBody: { contentType: "image/jpeg", size: 0 },
    },
    {
      case: "the size of image is not an integer",
      requestBody: { contentType: "image/jpeg", size: 1.7 },
    },
  ])("returns 400 when $case", async ({ requestBody }) => {
    const user = await createTestUser();
    const accessCookie = createAccessTokenCookie(user.id);

    await request(createApp())
      .post("/users/me/profile-image/upload-url")
      .set("Origin", env.frontendOrigin)
      .set("Cookie", accessCookie)
      .send(requestBody)
      .expect(400);
  });
});
