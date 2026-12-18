import { createApp } from "@/app.js";
import { createCloudfrontSignedUrl } from "@/lib/cloudfront.js";
import { prisma } from "@/lib/prisma.js";
import { createAccessTokenCookie } from "@/tests/helpers/createAccessTokenCookie.js";
import { createTestUser } from "@/tests/helpers/createTestUser.js";
import { getBody } from "@/tests/helpers/getBody.js";
import "@/tests/integration.setup.js";
import type { GetProfileImageDetailResponseBody } from "@/types/api.types.js";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/cloudfront.js", () => ({ createCloudfrontSignedUrl: vi.fn() }));

const sign = vi.mocked(createCloudfrontSignedUrl);
const detailRequest = (handle: string) =>
  request(createApp()).get(`/users/${handle}/profile-image/detail`);

describe("GET /users/:handle/profile-image/detail", () => {
  beforeEach(() => {
    sign.mockReset();
  });

  it.each(["self", "other user"])("returns a signed detail URL for %s", async (viewer) => {
    const target = await createTestUser();
    const requester = viewer === "self" ? target : await createTestUser({ username: "viewer" });
    const imageKey = `profiles/${target.id}/b225010a-2f1e-43ac-aa13-a82d762a73ab`;
    await prisma.user.update({ where: { id: target.id }, data: { imageKey } });
    const detailUrl = `https://cdn.example.test/${imageKey}/detail.webp?Signature=test`;
    sign.mockResolvedValue(detailUrl);

    const response = await detailRequest(target.handle)
      .set("Cookie", createAccessTokenCookie(requester.id))
      .expect(200);

    expect(getBody<GetProfileImageDetailResponseBody>(response)).toEqual({ detailUrl });
    expect(sign).toHaveBeenCalledWith(`${imageKey}/detail.webp`);
  });

  it("returns null when no image is registered, even for a legacy image", async () => {
    const target = await createTestUser({ profileImage: "https://example.test/legacy.jpg" });

    const response = await detailRequest(target.handle)
      .set("Cookie", createAccessTokenCookie(target.id))
      .expect(200);

    expect(getBody<GetProfileImageDetailResponseBody>(response)).toEqual({ detailUrl: null });
    expect(sign).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests", async () => {
    await detailRequest("missing-handle").expect(401);
    expect(sign).not.toHaveBeenCalled();
  });

  it("returns 404 for a missing handle", async () => {
    const requester = await createTestUser();

    await detailRequest("missing-handle")
      .set("Cookie", createAccessTokenCookie(requester.id))
      .expect(404);

    expect(sign).not.toHaveBeenCalled();
  });

  it("returns 500 when signing fails", async () => {
    const target = await createTestUser();
    const imageKey = `profiles/${target.id}/b225010a-2f1e-43ac-aa13-a82d762a73ab`;
    await prisma.user.update({ where: { id: target.id }, data: { imageKey } });
    sign.mockRejectedValue(new Error("Signing failed"));

    await detailRequest(target.handle)
      .set("Cookie", createAccessTokenCookie(target.id))
      .expect(500);
  });
});
