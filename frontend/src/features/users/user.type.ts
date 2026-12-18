export type PublicUserIdentity = {
  id: number;
  handle: string;
  displayName: string;
};

export type UserSearchResult = {
  handle: string;
  displayName: string;
  thumbnailUrl: string | null;
};

export type UserProfile = {
  id: number;
  handle: string;
  displayName: string;
  bio: string | null;
  thumbnailUrl: string | null;
};

export type UpdateUserProfileInput = {
  handle?: string;
  displayName?: string;
  bio?: string | null;
};

export type UpdatedUserProfile = {
  username: string;
  handle: string;
  displayName: string;
  bio: string | null;
};
