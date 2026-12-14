export type RegisterInput = {
  username: string;
  password: string;
  displayName: string;
};

export type RegisterResponseBody = {
  id: number;
  username: string;
  handle: string;
  displayName: string;
};

export type CreateUserData = {
  username: string;
  handle: string;
  passwordHash: string;
  displayName: string;
};

export type CreateRefreshSessionData = {
  tokenHash: string;
  userId: number;
  expiresAt: Date;
};

export type RotateRefreshSessionData = {
  previousTokenHash: string;
  tokenHash: string;
  userId: number;
  expiresAt: Date;
};

export type LoginInput = {
  username: string;
  password: string;
};

export type LoginResponseBody = Record<string, never>;

export type RefreshResponseBody = Record<string, never>;

export type LogoutResponseBody = Record<string, never>;

export type MeResponseBody = {
  id: number;
  username: string;
  handle: string;
  displayName: string;
};

export type GetUserProfileResponseBody = {
  id: number;
  handle: string;
  displayName: string;
  bio: string | null;
  profileImage: string | null;
};

export type UserProfileResponseBody = {
  username: string;
  handle: string;
  displayName: string;
  bio: string | null;
  profileImage: string | null;
};

export type UpdateUserProfileInput = {
  handle?: string;
  displayName?: string;
  bio?: string | null;
  profileImage?: string | null;
};

export type SearchUsersResponseBody = {
  handle: string;
  displayName: string;
  profileImage: string | null;
}[];

export type SearchUsersQuery = {
  query: string;
};

export type CreateProfileImageUploadUrlResponseBody = {
  uploadUrl: string;
  objectKey: string;
};

export type CreateProfileImageUploadUrlInput = {
  contentType: string;
  size: number;
};

export type RegisterProfileImageResponseBody = {
  thumbnailUrl: string;
};

export type UploadProfileImageResponseBody = RegisterProfileImageResponseBody & {
  detailUrl: string;
};

export type RegisterProfileImageInput = {
  image: Buffer;
  cropX: number;
  cropY: number;
  cropSize: number;
};

export type UploadProfileImageInput = {
  objectKey: string;
  crop: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
};

export type CreateConversationInput = {
  targetHandle: string;
};

export type CreateConversationResponseBody = {
  id: number;
  participants: {
    id: number;
    handle: string;
    displayName: string;
    profileImage: string | null;
  }[];
  createdAt: string;
  lastActivityAt: string;
};

export type ConversationResponseBody = {
  id: number;
  participants: {
    id: number;
    handle: string;
    displayName: string;
    profileImage: string | null;
  }[];
  createdAt: string;
  lastActivityAt: string;
};

export type GetConversationsResponseBody = {
  conversations: {
    id: number;
    otherUser: {
      id: number;
      handle: string;
      displayName: string;
      profileImage: string | null;
    };
    lastMessage: {
      id: number;
      content: string;
      senderId: number;
      createdAt: string;
    } | null;
    lastActivityAt: string;
  }[];
  nextCursor: number | null;
};

export type GetConversationsQuery = {
  cursor?: string;
  limit?: string;
};

export type CreateMessageInput = {
  content: string;
};

export type MessageResponseBody = {
  id: number;
  content: string;
  sender: CreateMessageResponseBody["sender"];
  createdAt: string;
};

export type GetMessagesResponseBody = {
  messages: MessageResponseBody[];
  nextCursor: number | null;
};

export type CreateMessageResponseBody = {
  id: number;
  content: string;
  sender: {
    id: number;
    handle: string;
    displayName: string;
    profileImage: string | null;
  };
  createdAt: string;
};
