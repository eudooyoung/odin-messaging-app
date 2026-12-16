import type { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/api/apiFetch.ts";
import { UserFacingError } from "@/api/UserFacingError.ts";
import { createTestQueryClient } from "@/tests/createTestQueryClient.ts";
import { jsonResponse } from "@/tests/jsonResponse.ts";
import type { UserProfile } from "./user.type.ts";
import {
  USER_PROFILE_QUERY_ERROR_MESSAGE,
  UserProfileNotFoundError,
  userProfileQueryOptions,
} from "./userProfileQuery.ts";

vi.mock("@/api/apiFetch.ts", () => ({
  apiFetch: vi.fn(),
}));

describe("userProfileQueryOptions", () => {
  let queryClient: QueryClient;

  const profileResponse = (profile: UserProfile) => jsonResponse(profile);

  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  afterEach(() => {
    queryClient.clear();
  });

  it("gets and returns the requested user's profile", async () => {
    const handle = "profile-user";
    const profile = {
      id: 2,
      handle,
      displayName: "Profile User",
      bio: "Hello, I'm a profile user.",
      thumbnailUrl: "https://example.com/profile-user.jpg",
    };
    vi.mocked(apiFetch).mockResolvedValue(profileResponse(profile));
    const result = await queryClient.query(userProfileQueryOptions(handle));

    expect(apiFetch).toHaveBeenCalledWith(`/users/${handle}`, {
      signal: expect.any(AbortSignal),
    });
    expect(result).toEqual(profile);
  });

  it("replaces the cached thumbnail on refetch, including when it is removed", async () => {
    const options = userProfileQueryOptions("profile-user");
    const profile = {
      id: 2,
      handle: "profile-user",
      displayName: "Profile User",
      bio: null,
      thumbnailUrl: "https://cdn.example.test/old.webp",
    };
    queryClient.setQueryData(options.queryKey, profile);

    for (const thumbnailUrl of ["https://cdn.example.test/new.webp", null]) {
      const refreshed = { ...profile, thumbnailUrl };
      vi.mocked(apiFetch).mockResolvedValueOnce(profileResponse(refreshed));
      await queryClient.fetchQuery(options);
      expect(queryClient.getQueryData(options.queryKey)).toEqual(refreshed);
    }
  });

  it("uses the requested handle in the query key", () => {
    const firstUserQuery = userProfileQueryOptions("first-user");
    const secondUserQuery = userProfileQueryOptions("second-user");

    expect(firstUserQuery.queryKey).toEqual(["users", "profile", "first-user"]);
    expect(secondUserQuery.queryKey).toEqual(["users", "profile", "second-user"]);
  });

  it.each(["alice#1", "a/b", "name?x"])(
    "encodes the handle %s when using it as a URL path segment",
    async (handle) => {
      const profile = {
        id: 2,
        handle,
        displayName: "Profile User",
        bio: null,
        thumbnailUrl: null,
      };
      vi.mocked(apiFetch).mockResolvedValue(profileResponse(profile));
      await queryClient.query(userProfileQueryOptions(handle));

      expect(apiFetch).toHaveBeenCalledWith(`/users/${encodeURIComponent(handle)}`, {
        signal: expect.any(AbortSignal),
      });
    },
  );

  describe("errors", () => {
    it("does not retry and throws a profile-not-found error when the requested profile does not exist", async () => {
      // Enable the browser retry policy that the test helper disables.
      queryClient.setDefaultOptions({ queries: { retry: 3, retryDelay: 0 } });
      vi.mocked(apiFetch).mockResolvedValue(new Response(null, { status: 404 }));
      const result = queryClient.query(userProfileQueryOptions("missing-user"));

      await expect(result).rejects.toBeInstanceOf(UserProfileNotFoundError);
      await expect(result).rejects.toThrow("Profile not found");
      expect(apiFetch).toHaveBeenCalledTimes(1);
    });

    it("throws a generic user-facing error for other unsuccessful responses", async () => {
      vi.mocked(apiFetch).mockResolvedValue(new Response(null, { status: 500 }));
      const result = queryClient.query(userProfileQueryOptions("profile-user"));

      await expect(result).rejects.toBeInstanceOf(UserFacingError);
      await expect(result).rejects.toThrow(USER_PROFILE_QUERY_ERROR_MESSAGE);
    });

    it("preserves the original error when apiFetch rejects", async () => {
      const transportError = new TypeError("Failed to fetch");
      vi.mocked(apiFetch).mockRejectedValue(transportError);
      const result = queryClient.query(userProfileQueryOptions("profile-user"));

      await expect(result).rejects.toBe(transportError);
    });
  });
});
