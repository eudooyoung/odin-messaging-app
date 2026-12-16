import { beforeEach, describe, expect, it, vi } from "vitest";
import ForbiddenError from "@/errors/forbiddenError.js";
import NotFoundError from "@/errors/notFoundError.js";
import type { findConversationById } from "@/repositories/conversation.repository.js";
import { getConversationService } from "@/services/conversation.service.js";

const { findConversationByIdMock } = vi.hoisted(() => ({
  findConversationByIdMock: vi.fn<typeof findConversationById>(),
}));

vi.mock("@/repositories/conversation.repository.js", () => ({
  findConversationById: findConversationByIdMock,
}));

beforeEach(() => {
  vi.resetAllMocks();
});

describe("getConversationService", () => {
  it("returns the conversation when the current user is a participant", async () => {
    const currentUserId = 1;
    const conversationId = 10;
    const conversation = {
      id: conversationId,
      participants: [
        {
          id: currentUserId,
          handle: "current_handle",
          displayName: "Current User",
          imageKey: null,
        },
        {
          id: 2,
          handle: "other_handle",
          displayName: "Other User",
          imageKey: null,
        },
      ],
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
      lastActivityAt: new Date("2026-09-01T01:00:00.000Z"),
    };

    findConversationByIdMock.mockResolvedValue(conversation);

    const result = await getConversationService(currentUserId, conversationId);

    expect(findConversationByIdMock).toHaveBeenCalledWith(conversationId);
    expect(result).toEqual({
      ...conversation,
      participants: conversation.participants.map(({ id, handle, displayName }) => ({
        id,
        handle,
        displayName,
        thumbnailUrl: null,
      })),
    });
  });

  it("throws a not found error when the conversation does not exist", async () => {
    const currentUserId = 1;
    const conversationId = 10;

    findConversationByIdMock.mockResolvedValue(null);

    const result = getConversationService(currentUserId, conversationId);

    await expect(result).rejects.toBeInstanceOf(NotFoundError);
    await expect(result).rejects.toMatchObject({ statusCode: 404 });
  });

  it("throws a forbidden error when the current user is not a participant", async () => {
    const currentUserId = 1;
    const conversationId = 10;
    const conversation = {
      id: conversationId,
      participants: [
        {
          id: 2,
          handle: "first_participant",
          displayName: "First Participant",
          imageKey: null,
        },
        {
          id: 3,
          handle: "second_participant",
          displayName: "Second Participant",
          imageKey: null,
        },
      ],
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
      lastActivityAt: new Date("2026-09-01T01:00:00.000Z"),
    };

    findConversationByIdMock.mockResolvedValue(conversation);

    const result = getConversationService(currentUserId, conversationId);

    await expect(result).rejects.toBeInstanceOf(ForbiddenError);
    await expect(result).rejects.toMatchObject({ statusCode: 403 });
  });
});
