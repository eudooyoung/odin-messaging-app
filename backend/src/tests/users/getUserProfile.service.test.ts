import { beforeEach, describe, expect, it, vi } from "vitest";
import NotFoundError from "@/errors/notFoundError.js";
import type { findUserProfileByHandle } from "@/repositories/user.repository.js";
import { getUserProfileService } from "@/services/user.service.js";

const { findUserProfileByHandleMock } = vi.hoisted(() => ({
  findUserProfileByHandleMock: vi.fn<typeof findUserProfileByHandle>(),
}));

vi.mock("@/repositories/user.repository.js", () => ({
  findUserProfileByHandle: findUserProfileByHandleMock,
}));

beforeEach(() => {
  vi.resetAllMocks();
});

describe("getUserProfileService", () => {
  it("returns the user's public profile", async () => {
    const handle = "existing_user_handle";
    const userProfile = {
      id: 1,
      handle,
      displayName: "Existing User",
      bio: "Hello, I'm an existing user.",
      imageKey: null,
    };

    findUserProfileByHandleMock.mockResolvedValue(userProfile);

    const result = await getUserProfileService(handle);

    expect(findUserProfileByHandleMock).toHaveBeenCalledWith(handle);
    expect(result).toEqual({
      id: userProfile.id,
      handle,
      displayName: userProfile.displayName,
      bio: userProfile.bio,
      thumbnailUrl: null,
    });
  });

  it("throws a not found error when the user does not exist", async () => {
    const handle = "missing-handle";

    findUserProfileByHandleMock.mockResolvedValue(null);

    const result = getUserProfileService(handle);

    expect(findUserProfileByHandleMock).toHaveBeenCalledWith(handle);
    await expect(result).rejects.toBeInstanceOf(NotFoundError);
    await expect(result).rejects.toMatchObject({ statusCode: 404 });
  });
});
