import ConflictError from "@/errors/conflictError.js";
import ForbiddenError from "@/errors/forbiddenError.js";
import NotFoundError from "@/errors/notFoundError.js";
import UnauthorizedError from "@/errors/unauthorizedError.js";
import { createCloudfrontSignedUrl } from "@/lib/cloudfront";
import { isHandleUniqueConstraintError } from "@/lib/handleUniqueConstraint.js";
import { createPresignedPutUrl, deleteObject, getObject, putObject } from "@/lib/s3";
import {
  findUserProfileByHandle,
  findUserProfileImageVersion,
  searchUsers,
  updateUserProfile,
  updateUserProfileImage,
} from "@/repositories/user.repository.js";
import type {
  CreateProfileImageUploadUrlInput,
  UpdateUserProfileInput,
  UploadProfileImageInput,
} from "@/types/api.types.js";
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/client";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

export const getUserProfileService = async (handle: string) => {
  const userProfile = await findUserProfileByHandle(handle);

  if (!userProfile) {
    throw new NotFoundError("User not found", "USER_NOT_FOUND");
  }

  return userProfile;
};

export const updateUserProfileService = async (
  userId: number,
  updateData: UpdateUserProfileInput,
) => {
  try {
    return await updateUserProfile(userId, updateData);
  } catch (error) {
    if (isHandleUniqueConstraintError(error)) {
      throw new ConflictError("Handle already exists", "HANDLE_ALREADY_EXISTS");
    }

    if (error instanceof PrismaClientKnownRequestError && error.code === "P2025") {
      throw new UnauthorizedError("Invalid credentials", "INVALID_CREDENTIALS");
    }

    throw error;
  }
};

export const searchUsersService = async (query: string, currentUserId: number) => {
  const users = await searchUsers(query, currentUserId);

  return users;
};

export const createProfileImageUploadUrlService = async (
  userId: number,
  imageData: CreateProfileImageUploadUrlInput,
) => {
  const objectKey = `uploads/${userId}/${randomUUID()}`;
  const uploadUrl = await createPresignedPutUrl(objectKey, imageData);
  return { uploadUrl, objectKey };
};

export const uploadProfileImageService = async (
  userId: number,
  { objectKey: originalObjectKey, crop: { x, y, width, height } }: UploadProfileImageInput,
) => {
  const uploadPrefix = `uploads/${userId}/`;
  if (!originalObjectKey.startsWith(uploadPrefix)) {
    throw new ForbiddenError("Image upload belongs to another user");
  }

  const user = await findUserProfileImageVersion(userId);
  if (!user) {
    throw new UnauthorizedError("Invalid credentials", "INVALID_CREDENTIALS");
  }

  const imagePrefix = `profiles/${userId}/${originalObjectKey.slice(uploadPrefix.length)}`;
  const thumbnailKey = `${imagePrefix}/thumbnail.webp`;
  const detailKey = `${imagePrefix}/detail.webp`;

  const originalBody = await getObject(originalObjectKey);
  if (!originalBody) {
    throw new NotFoundError("Image upload not found");
  }

  const original = sharp(await originalBody.transformToByteArray(), {
    limitInputPixels: 25_000_000,
  }).autoOrient();
  const [thumbnail, detail] = await Promise.all([
    original.clone().extract({ left: x, top: y, width, height }).resize(128, 128).webp().toBuffer(),
    original
      .clone()
      .resize(2048, 2048, { fit: "inside", withoutEnlargement: true })
      .webp()
      .toBuffer(),
  ]);

  await Promise.all([
    putObject(thumbnailKey, thumbnail, "image/webp"),
    putObject(detailKey, detail, "image/webp"),
  ]);

  const { count } = await updateUserProfileImage(userId, user.profileImageVersion, imagePrefix);
  if (count === 0) {
    throw new ConflictError("Profile image changed during registration");
  }

  try {
    await deleteObject(originalObjectKey);
  } catch (error) {
    console.error("Failed to delete temporary profile image", originalObjectKey, error);
  }

  const [thumbnailUrl, detailUrl] = await Promise.all([
    createCloudfrontSignedUrl(thumbnailKey),
    createCloudfrontSignedUrl(detailKey),
  ]);
  return { thumbnailUrl, detailUrl };
};
