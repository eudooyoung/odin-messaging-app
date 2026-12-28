import BadRequestError from "@/errors/badRequestError.js";
import ConflictError from "@/errors/conflictError.js";
import NotFoundError from "@/errors/notFoundError.js";
import UnauthorizedError from "@/errors/unauthorizedError.js";
import { createCloudfrontSignedUrl, deleteCloudfrontSignedUrl } from "@/lib/cloudfront";
import { isHandleUniqueConstraintError } from "@/lib/handleUniqueConstraint.js";
import { deleteObject, putObject } from "@/lib/s3";
import {
  findUserImageKeyByHandle,
  findUserProfileByHandle,
  searchUsers,
  updateUserProfile,
  updateUserProfileImage,
} from "@/repositories/user.repository.js";
import { withProfileImageThumbnail } from "@/services/profileImageThumbnail.js";
import type { RegisterProfileImageInput, UpdateUserProfileInput } from "@/types/api.types.js";
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/client";
import isAnimated from "is-animated";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

export const getUserProfileService = async (handle: string) => {
  const userProfile = await findUserProfileByHandle(handle);

  if (!userProfile) {
    throw new NotFoundError("User not found", "USER_NOT_FOUND");
  }

  return withProfileImageThumbnail(userProfile);
};

export const getProfileImageDetailService = async (handle: string) => {
  const user = await findUserImageKeyByHandle(handle);
  if (!user) throw new NotFoundError("User not found", "USER_NOT_FOUND");

  const detailUrl =
    user.imageKey === null ? null : await createCloudfrontSignedUrl(`${user.imageKey}/detail.webp`);
  return { detailUrl };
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

  return Promise.all(users.map(withProfileImageThumbnail));
};

const maxImagePixels = 25_000_000;

const getApngFrameCount = (bytes: Buffer) => {
  // acTL precedes IDAT and counts animation frames even when the default image is excluded.
  // is-animated can miss frames separated by ancillary chunks or count a default image as a frame.
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > bytes.length) return;

    const type = bytes.toString("latin1", offset + 4, offset + 8);
    if (type === "acTL" && length === 8) return bytes.readUInt32BE(offset + 8);
    if (type === "IDAT" || type === "IEND") return;
    offset = end;
  }
};

const invalidProfileImage = (message = "Invalid profile image") =>
  new BadRequestError(message, "INVALID_IMAGE_REQUEST");

const decodeOriginalProfileImage = async (bytes: Buffer) => {
  try {
    const original = sharp(bytes, { limitInputPixels: maxImagePixels }).autoOrient();
    const { format, width, height } = await original.metadata();
    if (format !== "jpeg" && format !== "png" && format !== "webp") {
      throw invalidProfileImage("Unsupported image format");
    }

    if (width * height > maxImagePixels) {
      throw invalidProfileImage();
    }

    if (format !== "jpeg") {
      const frameCount = format === "png" ? getApngFrameCount(bytes) : undefined;
      if (frameCount === undefined ? isAnimated(bytes) : frameCount > 1) {
        throw invalidProfileImage("Animated profile images are not supported");
      }
    }

    // Decode before cropping or encoding so errors in those operations remain processing errors.
    return await original.raw().toBuffer({ resolveWithObject: true });
  } catch (error) {
    if (error instanceof BadRequestError) {
      throw error;
    }

    throw invalidProfileImage();
  }
};

export const processProfileImage = ({ image, ...crop }: RegisterProfileImageInput) =>
  renderProfileImage(image, crop);

export const processCenteredProfileImage = (image: Buffer) => renderProfileImage(image);

const renderProfileImage = async (
  image: Buffer,
  crop?: Omit<RegisterProfileImageInput, "image">,
) => {
  const { data, info } = await decodeOriginalProfileImage(image);
  const side = Math.min(info.width, info.height);
  const { cropX, cropY, cropSize } = crop ?? {
    cropX: Math.floor((info.width - side) / 2),
    cropY: Math.floor((info.height - side) / 2),
    cropSize: side,
  };
  if (cropX + cropSize > info.width || cropY + cropSize > info.height) {
    throw invalidProfileImage("Crop is outside the image bounds");
  }

  const original = sharp(data, {
    raw: { width: info.width, height: info.height, channels: info.channels },
  });
  const [thumbnail, detail] = await Promise.all([
    original
      .clone()
      .extract({ left: cropX, top: cropY, width: cropSize, height: cropSize })
      .resize(128, 128)
      .webp()
      .toBuffer(),
    original
      .clone()
      .resize(2048, 2048, { fit: "inside", withoutEnlargement: true })
      .webp()
      .toBuffer(),
  ]);
  return { thumbnail, detail };
};

const deleteUnreferencedProfileImages = async (thumbnailKey: string, detailKey: string) => {
  await Promise.all(
    [thumbnailKey, detailKey].map(async (objectKey) => {
      try {
        await deleteObject(objectKey);
      } catch (error) {
        console.error("Failed to delete unreferenced profile image", objectKey, error);
      }
    }),
  );
};

const cleanupPreviousProfileImage = async (previousImageKey: string | null) => {
  if (previousImageKey === null) return;

  const thumbnailKey = `${previousImageKey}/thumbnail.webp`;
  const detailKey = `${previousImageKey}/detail.webp`;
  deleteCloudfrontSignedUrl(thumbnailKey);
  deleteCloudfrontSignedUrl(detailKey);
  await deleteUnreferencedProfileImages(thumbnailKey, detailKey);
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

export const uploadProfileImageVariants = async (
  imagePrefix: string,
  { thumbnail, detail }: Awaited<ReturnType<typeof processProfileImage>>,
) => {
  const thumbnailKey = `${imagePrefix}/thumbnail.webp`;
  const detailKey = `${imagePrefix}/detail.webp`;
  const writes = await Promise.allSettled([
    putObject(thumbnailKey, thumbnail, "image/webp"),
    putObject(detailKey, detail, "image/webp"),
  ]);
  const failedWrite = writes.find((result) => result.status === "rejected");
  if (failedWrite) throw failedWrite.reason;
  return thumbnailKey;
};

const storeProfileImage = async (
  userId: number,
  imagePrefix: string,
  variants: Awaited<ReturnType<typeof processProfileImage>>,
) => {
  const thumbnailKey = await uploadProfileImageVariants(imagePrefix, variants).catch(
    async (error: unknown) => {
      await deleteUnreferencedProfileImages(
        `${imagePrefix}/thumbnail.webp`,
        `${imagePrefix}/detail.webp`,
      );
      throw error;
    },
  );
  const detailKey = `${imagePrefix}/detail.webp`;

  const update = await updateUserProfileImage(userId, imagePrefix).catch(async (error: unknown) => {
    if (
      error instanceof PrismaClientKnownRequestError &&
      rejectedProfileImageUpdateCodes.has(error.code)
    ) {
      await deleteUnreferencedProfileImages(thumbnailKey, detailKey);
    } else {
      console.error(
        "Profile image registration DB update result is unknown",
        { userId, thumbnailKey, detailKey },
        error,
      );
    }
    throw error;
  });

  if ("rejection" in update) {
    await deleteUnreferencedProfileImages(thumbnailKey, detailKey);
    throw update.rejection;
  }

  await cleanupPreviousProfileImage(update.previousImageKey);

  return { created: update.previousImageKey === null, thumbnailKey };
};

export const registerProfileImageService = async (
  userId: number,
  input: RegisterProfileImageInput,
) => {
  const variants = await processProfileImage(input);
  const imagePrefix = `profiles/${userId}/${randomUUID()}`;
  const { created, thumbnailKey } = await storeProfileImage(userId, imagePrefix, variants);
  const thumbnailUrl = await createCloudfrontSignedUrl(thumbnailKey);
  return { created, thumbnailUrl };
};

export const deleteProfileImageService = async (userId: number) => {
  const update = await updateUserProfileImage(userId, null);
  if ("rejection" in update) throw update.rejection;

  await cleanupPreviousProfileImage(update.previousImageKey);
};
