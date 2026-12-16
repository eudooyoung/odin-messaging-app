import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "@/app.js";
import { createAccessTokenCookie } from "@/tests/helpers/createAccessTokenCookie.js";
import { createTestUser } from "@/tests/helpers/createTestUser.js";
import { getBody } from "@/tests/helpers/getBody.js";
import "@/tests/integration.setup.js";
import type { GetUserProfileResponseBody } from "@/types/api.types";

vi.mock("@/lib/cloudfront.js", () => ({
  createCloudfrontSignedUrl: vi.fn((key: string) =>
    Promise.resolve(`https://cdn.example.test/${key}?Signature=test`),
  ),
}));

describe("GET /users/:handle", () => {
  it.each([null, "profiles/21/8fbeb0b0-de1e-43b7-8bc6-c9bb048cf26b"])(
    "returns the public profile when imageKey is %s",
    async (imageKey) => {
      const app = createApp();
      const credentials = {
        username: "requesting-user",
        password: "secure-password",
        displayName: "Requesting User",
      };
      const targetUser = await createTestUser({
        username: "profile-user",
        handle: "profile_user_handle",
        displayName: "Profile User",
        bio: "Hello, I'm a profile user.",
        profileImage: "https://example.com/profile.jpg",
        imageKey,
      });
      const requestingUser = await createTestUser(credentials);
      const accessCookie = createAccessTokenCookie(requestingUser.id);

      const response = await request(app)
        .get(`/users/${targetUser.handle}`)
        .set("Cookie", accessCookie);

      expect(response.status).toBe(200);

      const body = getBody<GetUserProfileResponseBody>(response);
      expect(body).toEqual({
        id: targetUser.id,
        handle: targetUser.handle,
        displayName: targetUser.displayName,
        bio: targetUser.bio,
        thumbnailUrl: imageKey
          ? `https://cdn.example.test/${imageKey}/thumbnail.webp?Signature=test`
          : null,
      });
    },
  );

  it("returns 401 when the access token cookie is missing", async () => {
    const response = await request(createApp()).get("/users/profile-user-handle");

    expect(response.status).toBe(401);
  });

  it("returns 404 when the user does not exist", async () => {
    const app = createApp();
    const credentials = {
      username: "requesting-user",
      password: "secure-password",
      displayName: "Requesting User",
    };
    const requestingUser = await createTestUser(credentials);
    const accessCookie = createAccessTokenCookie(requestingUser.id);

    const response = await request(app).get("/users/missing-handle").set("Cookie", accessCookie);

    expect(response.status).toBe(404);
  });
});
