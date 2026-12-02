import BadRequestError from "@/errors/badRequestError.js";
import ConflictError from "@/errors/conflictError.js";
import ForbiddenError from "@/errors/forbiddenError.js";
import NotFoundError from "@/errors/notFoundError.js";
import UnauthorizedError from "@/errors/unauthorizedError.js";
import UnprocessableContentError from "@/errors/unprocessableContentError.js";
import { createCloudfrontSignedUrl } from "@/lib/cloudfront";
import { isHandleUniqueConstraintError } from "@/lib/handleUniqueConstraint.js";
import { createPresignedPutUrl, deleteObject, getObject, putObject } from "@/lib/s3";
import {
  findUserProfileByHandle,
  findUserProfileImageState,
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

const readOriginalProfileImage = async (objectKey: string) => {
  const body = await getObject(objectKey);
  if (!body) {
    return undefined;
  }

  const stream: AsyncIterable<unknown> = body;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of stream) {
    if (!(chunk instanceof Uint8Array)) {
      throw new Error("Expected bytes in the S3 object body");
    }

    size += chunk.byteLength;
    if (size > 5 * 1024 * 1024) {
      throw new UnprocessableContentError("Image exceeds the 5 MB limit");
    }
    chunks.push(chunk);
  }

  return Buffer.concat(chunks, size);
};

const decodeOriginalProfileImage = async (bytes: Buffer) => {
  try {
    const original = sharp(bytes, { limitInputPixels: 25_000_000 }).autoOrient();
    const { format } = await original.metadata();
    if (format !== "jpeg" && format !== "png" && format !== "webp") {
      throw new UnprocessableContentError("Unsupported image format");
    }

    // Decode before cropping or encoding so errors in those operations remain processing errors.
    return await original.raw().toBuffer({ resolveWithObject: true });
  } catch (error) {
    if (error instanceof UnprocessableContentError) {
      throw error;
    }

    throw new UnprocessableContentError("Invalid profile image");
  }
};

const deleteUnregisteredProfileImages = async (thumbnailKey: string, detailKey: string) => {
  await Promise.all(
    [thumbnailKey, detailKey].map(async (objectKey) => {
      try {
        await deleteObject(objectKey);
      } catch (error) {
        console.error("Failed to delete unregistered profile image", objectKey, error);
      }
    }),
  );
};

// These Prisma errors confirm the write was rejected. Connection loss may hide a commit.
const rejectedProfileImageUpdateCodes = new Set([
  "P2000",
  "P2002",
  "P2003",
  "P2004",
  "P2011",
  "P2020",
  "P2034",
]);

const createProfileImageSignedUrls = async (prefix: string) => {
  const [thumbnailUrl, detailUrl] = await Promise.all([
    createCloudfrontSignedUrl(`${prefix}/thumbnail.webp`),
    createCloudfrontSignedUrl(`${prefix}/detail.webp`),
  ]);
  return { thumbnailUrl, detailUrl };
};

const getMatchingImagePrefix = (storedPrefix: string | null | undefined, profilePrefix: string) => {
  if (storedPrefix === profilePrefix || storedPrefix?.startsWith(`${profilePrefix}/`)) {
    return storedPrefix;
  }
};

export const uploadProfileImageService = async (
  userId: number,
  { objectKey: originalObjectKey, crop: { x, y, width, height } }: UploadProfileImageInput,
) => {
  const uploadPrefix = `uploads/${userId}/`;
  if (!originalObjectKey.startsWith(uploadPrefix)) {
    throw new ForbiddenError("Image upload belongs to another user");
  }

  const user = await findUserProfileImageState(userId);
  if (!user) {
    throw new UnauthorizedError("Invalid credentials", "INVALID_CREDENTIALS");
  }

  const uuid = originalObjectKey.slice(uploadPrefix.length);
  const profilePrefix = `profiles/${userId}/${uuid}`;
  const registeredPrefix = getMatchingImagePrefix(user.profileImageKey, profilePrefix);
  if (registeredPrefix) {
    return createProfileImageSignedUrls(registeredPrefix);
  }

  const findRegisteredPrefix = async () => {
    const current = await findUserProfileImageState(userId);
    return getMatchingImagePrefix(current?.profileImageKey, profilePrefix);
  };

  const bytes = await readOriginalProfileImage(originalObjectKey);
  if (!bytes) {
    const currentPrefix = await findRegisteredPrefix();
    if (currentPrefix) {
      return createProfileImageSignedUrls(currentPrefix);
    }
    throw new NotFoundError("Image upload not found");
  }

  const { data, info } = await decodeOriginalProfileImage(bytes);
  if (x + width > info.width || y + height > info.height) {
    throw new BadRequestError("Crop is outside the image bounds", "INVALID_IMAGE_REQUEST");
  }

  const original = sharp(data, {
    raw: { width: info.width, height: info.height, channels: info.channels },
  });
  const [thumbnail, detail] = await Promise.all([
    original.clone().extract({ left: x, top: y, width, height }).resize(128, 128).webp().toBuffer(),
    original
      .clone()
      .resize(2048, 2048, { fit: "inside", withoutEnlargement: true })
      .webp()
      .toBuffer(),
  ]);

  const imagePrefix = `${profilePrefix}/${randomUUID()}`;
  const thumbnailKey = `${imagePrefix}/thumbnail.webp`;
  const detailKey = `${imagePrefix}/detail.webp`;
  const writes = await Promise.allSettled([
    putObject(thumbnailKey, thumbnail, "image/webp"),
    putObject(detailKey, detail, "image/webp"),
  ]);
  const failedWrite = writes.find((result) => result.status === "rejected");
  if (failedWrite) {
    await deleteUnregisteredProfileImages(thumbnailKey, detailKey);
    throw failedWrite.reason;
  }

  const { count } = await updateUserProfileImage(
    userId,
    user.profileImageVersion,
    imagePrefix,
  ).catch(async (error: unknown) => {
    if (
      error instanceof PrismaClientKnownRequestError &&
      rejectedProfileImageUpdateCodes.has(error.code)
    ) {
      await deleteUnregisteredProfileImages(thumbnailKey, detailKey);
    } else {
      console.error(
        "Profile image registration DB update result is unknown",
        {
          userId,
          expectedProfileImageVersion: user.profileImageVersion,
          originalObjectKey,
          thumbnailKey,
          detailKey,
        },
        error,
      );
    }
    throw error;
  });

  if (count === 0) {
    await deleteUnregisteredProfileImages(thumbnailKey, detailKey);
    const currentPrefix = await findRegisteredPrefix();
    if (currentPrefix) {
      return createProfileImageSignedUrls(currentPrefix);
    }
    throw new ConflictError("Profile image changed during registration");
  }

  return createProfileImageSignedUrls(imagePrefix);
};
