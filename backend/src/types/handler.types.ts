import type { RequestHandler } from "express";
import {
  type ConversationResponseBody,
  type CreateConversationInput,
  type CreateConversationResponseBody,
  type CreateMessageInput,
  type CreateMessageResponseBody,
  type DeleteProfileImageResponseBody,
  type GetConversationsQuery,
  type GetConversationsResponseBody,
  type GetMessagesResponseBody,
  type GetProfileImageDetailResponseBody,
  type GetUserProfileResponseBody,
  type LoginInput,
  type LoginResponseBody,
  type LogoutResponseBody,
  type MeResponseBody,
  type RefreshResponseBody,
  type RegisterInput,
  type RegisterProfileImageInput,
  type RegisterProfileImageResponseBody,
  type RegisterResponseBody,
  type SearchUsersQuery,
  type SearchUsersResponseBody,
  type UpdateUserProfileInput,
  type UserProfileResponseBody,
} from "./api.types";

export type RegisterHandler = RequestHandler<
  Record<string, never>,
  RegisterResponseBody,
  RegisterInput
>;

export type LoginHandler = RequestHandler<Record<string, never>, LoginResponseBody, LoginInput>;

export type RefreshHandler = RequestHandler<
  Record<string, never>,
  RefreshResponseBody,
  Record<string, never>
>;

export type LogoutHandler = RequestHandler<
  Record<string, never>,
  LogoutResponseBody,
  Record<string, never>
>;

export type MeHandler = RequestHandler<
  Record<string, never>,
  MeResponseBody,
  Record<string, never>,
  Record<string, never>,
  { userId: number }
>;

export type GetUserProfileHandler = RequestHandler<
  { handle: string },
  GetUserProfileResponseBody,
  Record<string, never>,
  Record<string, never>,
  { userId: number }
>;

export type GetProfileImageDetailHandler = RequestHandler<
  { handle: string },
  GetProfileImageDetailResponseBody,
  Record<string, never>,
  Record<string, never>,
  { userId: number; handle: string }
>;

export type UpdateUserProfileHandler = RequestHandler<
  Record<string, never>,
  UserProfileResponseBody,
  UpdateUserProfileInput,
  Record<string, never>,
  { userId: number }
>;

export type SearchUsersHandler = RequestHandler<
  Record<string, never>,
  SearchUsersResponseBody,
  Record<string, never>,
  SearchUsersQuery,
  { userId: number; query: string }
>;

export type RegisterProfileImageHandler = RequestHandler<
  Record<string, never>,
  RegisterProfileImageResponseBody,
  RegisterProfileImageInput,
  Record<string, never>,
  { userId: number }
>;

export type CreateConversationHandler = RequestHandler<
  Record<string, never>,
  CreateConversationResponseBody,
  CreateConversationInput,
  Record<string, never>,
  { userId: number }
>;

export type GetConversationsHandler = RequestHandler<
  Record<string, never>,
  GetConversationsResponseBody,
  Record<string, never>,
  GetConversationsQuery,
  { userId: number; cursor?: number; limit?: number }
>;

export type GetConversationHandler = RequestHandler<
  { id: string },
  ConversationResponseBody,
  Record<string, never>,
  Record<string, never>,
  { userId: number; conversationId: number }
>;

export type CreateMessageHandler = RequestHandler<
  { id: string },
  CreateMessageResponseBody,
  CreateMessageInput,
  Record<string, never>,
  { userId: number; conversationId: number }
>;

export type GetMessagesHandler = RequestHandler<
  { id: string },
  GetMessagesResponseBody,
  Record<string, never>,
  GetConversationsQuery,
  {
    userId: number;
    conversationId: number;
    cursor?: number;
    limit?: number;
  }
>;

export type DeleteProfileImageHandler = RequestHandler<
  Record<string, never>,
  DeleteProfileImageResponseBody,
  Record<string, never>,
  Record<string, never>,
  { userId: number }
>;
