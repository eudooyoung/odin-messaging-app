import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "@/app.js";
import { prisma } from "@/lib/prisma.js";
import { createAccessTokenCookie } from "@/tests/helpers/createAccessTokenCookie.js";
import { createTestConversation } from "@/tests/helpers/createTestConversation.js";
import { createTestUser } from "@/tests/helpers/createTestUser.js";
import { getBody } from "@/tests/helpers/getBody.js";
import "@/tests/integration.setup.js";
import type { GetConversationsResponseBody } from "@/types/api.types.js";

vi.mock("@/lib/cloudfront.js", () => ({
  createCloudfrontSignedUrl: vi.fn((key: string) =>
    Promise.resolve(`https://cdn.example.test/${key}?Signature=test`),
  ),
}));

describe("GET /conversations", () => {
  it("returns conversations belonging to the authenticated user", async () => {
    const app = createApp();
    const credentials = {
      username: "current-user",
      password: "secure-password",
      displayName: "Current User",
    };
    const currentUser = await createTestUser(credentials);
    const imageKey = "profiles/23/8fbeb0b0-de1e-43b7-8bc6-c9bb048cf26b";
    const firstOtherUser = await createTestUser({
      username: "first-other-user",
      handle: "first_other_user",
      displayName: "First Other User",
      profileImage: "https://example.com/first-other-user.jpg",
      imageKey,
    });
    const secondOtherUser = await createTestUser({
      username: "second-other-user",
      handle: "second_other_user",
      displayName: "Second Other User",
    });
    const firstLastActivityAt = new Date("2026-09-01T01:00:00.000Z");
    const secondLastActivityAt = new Date("2026-09-01T02:00:00.000Z");
    const firstConversation = await createTestConversation({
      participantIds: [currentUser.id, firstOtherUser.id],
      lastActivityAt: firstLastActivityAt,
    });
    const secondConversation = await createTestConversation({
      participantIds: [currentUser.id, secondOtherUser.id],
      lastActivityAt: secondLastActivityAt,
    });
    const unrelatedConversation = await createTestConversation({
      participantIds: [firstOtherUser.id, secondOtherUser.id],
      lastActivityAt: new Date("2026-09-01T03:00:00.000Z"),
    });
    const firstLastMessage = await prisma.message.create({
      data: {
        content: "First conversation message",
        senderId: firstOtherUser.id,
        conversationId: firstConversation.id,
        createdAt: firstLastActivityAt,
      },
    });
    const secondLastMessage = await prisma.message.create({
      data: {
        content: "Second conversation message",
        senderId: currentUser.id,
        conversationId: secondConversation.id,
        createdAt: secondLastActivityAt,
      },
    });
    await prisma.message.create({
      data: {
        content: "Unrelated conversation message",
        senderId: firstOtherUser.id,
        conversationId: unrelatedConversation.id,
      },
    });
    const accessCookie = createAccessTokenCookie(currentUser.id);

    const response = await request(app).get("/conversations").set("Cookie", accessCookie);

    expect(response.status).toBe(200);

    const body = getBody<GetConversationsResponseBody>(response);
    expect(body.nextCursor).toBeNull();
    expect(body.conversations).toEqual([
      {
        id: secondConversation.id,
        otherUser: {
          id: secondOtherUser.id,
          handle: secondOtherUser.handle,
          displayName: secondOtherUser.displayName,
          thumbnailUrl: null,
        },
        lastMessage: {
          id: secondLastMessage.id,
          content: secondLastMessage.content,
          senderId: secondLastMessage.senderId,
          createdAt: secondLastMessage.createdAt.toISOString(),
        },
        lastActivityAt: secondConversation.lastActivityAt.toISOString(),
      },
      {
        id: firstConversation.id,
        otherUser: {
          id: firstOtherUser.id,
          handle: firstOtherUser.handle,
          displayName: firstOtherUser.displayName,
          thumbnailUrl: `https://cdn.example.test/${imageKey}/thumbnail.webp?Signature=test`,
        },
        lastMessage: {
          id: firstLastMessage.id,
          content: firstLastMessage.content,
          senderId: firstLastMessage.senderId,
          createdAt: firstLastMessage.createdAt.toISOString(),
        },
        lastActivityAt: firstConversation.lastActivityAt.toISOString(),
      },
    ]);
  });

  it("returns consecutive pages using the next cursor", async () => {
    const app = createApp();
    const credentials = {
      username: "current-user",
      password: "secure-password",
      displayName: "Current User",
    };
    const currentUser = await createTestUser(credentials);
    const firstOtherUser = await createTestUser({
      username: "first-other-user",
      displayName: "First Other User",
    });
    const secondOtherUser = await createTestUser({
      username: "second-other-user",
      displayName: "Second Other User",
    });
    const thirdOtherUser = await createTestUser({
      username: "third-other-user",
      displayName: "Third Other User",
    });
    const firstConversation = await createTestConversation({
      participantIds: [currentUser.id, firstOtherUser.id],
      lastActivityAt: new Date("2026-09-01T01:00:00.000Z"),
    });
    const secondConversation = await createTestConversation({
      participantIds: [currentUser.id, secondOtherUser.id],
      lastActivityAt: new Date("2026-09-01T02:00:00.000Z"),
    });
    const thirdConversation = await createTestConversation({
      participantIds: [currentUser.id, thirdOtherUser.id],
      lastActivityAt: new Date("2026-09-01T02:00:00.000Z"),
    });
    const accessCookie = createAccessTokenCookie(currentUser.id);
    const limit = 2;

    const firstPageResponse = await request(app)
      .get("/conversations")
      .query({ limit: String(limit) })
      .set("Cookie", accessCookie);

    expect(firstPageResponse.status).toBe(200);

    const firstPage = getBody<GetConversationsResponseBody>(firstPageResponse);
    const firstPageIds = firstPage.conversations.map(({ id }) => id);
    expect(firstPageIds).toEqual([thirdConversation.id, secondConversation.id]);
    expect(firstPage.nextCursor).toBe(secondConversation.id);

    const secondPageResponse = await request(app)
      .get("/conversations")
      .query({ cursor: String(firstPage.nextCursor), limit: String(limit) })
      .set("Cookie", accessCookie);

    expect(secondPageResponse.status).toBe(200);

    const secondPage = getBody<GetConversationsResponseBody>(secondPageResponse);
    const secondPageIds = secondPage.conversations.map(({ id }) => id);
    expect(secondPageIds).toEqual([firstConversation.id]);
    expect(secondPage.nextCursor).toBeNull();
  });

  it("returns an empty conversation list when the authenticated user has none", async () => {
    const app = createApp();
    const credentials = {
      username: "current-user",
      password: "secure-password",
      displayName: "Current User",
    };
    const currentUser = await createTestUser(credentials);
    const accessCookie = createAccessTokenCookie(currentUser.id);

    const response = await request(app).get("/conversations").set("Cookie", accessCookie);

    expect(response.status).toBe(200);
    expect(getBody<GetConversationsResponseBody>(response)).toEqual({
      conversations: [],
      nextCursor: null,
    });
  });

  it("returns 401 when the access token cookie is missing", async () => {
    const response = await request(createApp()).get("/conversations");

    expect(response.status).toBe(401);
  });

  it.each([
    {
      caseName: "cursor cannot be converted to a number",
      query: { cursor: "not-a-number" },
    },
    {
      caseName: "cursor is zero",
      query: { cursor: "0" },
    },
    {
      caseName: "cursor is negative",
      query: { cursor: "-1" },
    },
    {
      caseName: "cursor is a decimal",
      query: { cursor: "1.5" },
    },
    {
      caseName: "limit cannot be converted to a number",
      query: { limit: "not-a-number" },
    },
    {
      caseName: "limit is zero",
      query: { limit: "0" },
    },
    {
      caseName: "limit is negative",
      query: { limit: "-1" },
    },
    {
      caseName: "limit is a decimal",
      query: { limit: "1.5" },
    },
  ])("returns 400 when $caseName", async ({ query }) => {
    const app = createApp();
    const credentials = {
      username: "current-user",
      password: "secure-password",
      displayName: "Current User",
    };
    const currentUser = await createTestUser(credentials);
    const accessCookie = createAccessTokenCookie(currentUser.id);

    const response = await request(app)
      .get("/conversations")
      .query(query)
      .set("Cookie", accessCookie);

    expect(response.status).toBe(400);
  });
});
