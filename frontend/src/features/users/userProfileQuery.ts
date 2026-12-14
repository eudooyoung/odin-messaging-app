import { queryOptions, replaceEqualDeep } from "@tanstack/react-query";
import { apiFetch } from "@/api/apiFetch.ts";
import { UserFacingError } from "@/api/UserFacingError.ts";
import type { UserProfile } from "./user.type.ts";

export const USER_PROFILE_QUERY_ERROR_MESSAGE = "Failed to load profile";

export class UserProfileNotFoundError extends UserFacingError {
  constructor() {
    super("Profile not found");
  }
}

export const userProfileQueryOptions = (handle: string) =>
  queryOptions({
    queryKey: ["users", "profile", handle] as const,
    structuralSharing: (previousData, nextData) => {
      const previous = previousData as UserProfile | undefined;
      const next = nextData as UserProfile;
      // Profile reads still return the legacy image while registration supplies the thumbnail.
      if (
        previous?.id === next.id &&
        previous.thumbnailUrl &&
        !Object.hasOwn(next, "thumbnailUrl")
      ) {
        return replaceEqualDeep(previous, { ...next, thumbnailUrl: previous.thumbnailUrl });
      }
      return replaceEqualDeep(previous, next);
    },
    retry: (failureCount, error) =>
      !(error instanceof UserProfileNotFoundError) && failureCount < 3,
    queryFn: async ({ signal }): Promise<UserProfile> => {
      const response = await apiFetch(`/users/${encodeURIComponent(handle)}`, {
        signal,
      });

      if (response.status === 404) {
        throw new UserProfileNotFoundError();
      }

      if (!response.ok) {
        throw new UserFacingError(USER_PROFILE_QUERY_ERROR_MESSAGE);
      }

      return response.json() as Promise<UserProfile>;
    },
  });
