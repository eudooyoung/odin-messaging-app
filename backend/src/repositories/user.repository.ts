import type { CreateUserData, UpdateUserProfileInput } from "@/types/api.types";
import { prisma } from "@/lib/prisma.js";

export const createUser = ({ username, handle, passwordHash, displayName }: CreateUserData) =>
  prisma.user.create({
    data: {
      username,
      handle,
      passwordHash,
      displayName,
    },
    select: {
      id: true,
      username: true,
      handle: true,
      displayName: true,
    },
  });

export const findUserByUsername = (username: string) =>
  prisma.user.findUnique({
    where: { username },
    select: {
      id: true,
      username: true,
      passwordHash: true,
    },
  });

export const findUserByHandle = (handle: string) =>
  prisma.user.findUnique({
    where: { handle },
    select: {
      id: true,
      handle: true,
    },
  });

export const findUserById = (userId: number) =>
  prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      handle: true,
      displayName: true,
    },
  });

export const findUserProfileByHandle = (handle: string) =>
  prisma.user.findUnique({
    where: { handle },
    select: {
      id: true,
      handle: true,
      displayName: true,
      bio: true,
      profileImage: true,
    },
  });

export const updateUserProfile = (userId: number, updateData: UpdateUserProfileInput) =>
  prisma.user.update({
    where: { id: userId },
    data: updateData,
    select: {
      username: true,
      handle: true,
      displayName: true,
      bio: true,
      profileImage: true,
    },
  });

export const findUserProfileImageState = (userId: number) =>
  prisma.user.findUnique({
    where: { id: userId },
    select: { imageKey: true },
  });

type ProfileImageUpdate = { created: boolean } | { rejection: unknown };

export const updateUserProfileImage = async (
  userId: number,
  imageKey: string,
): Promise<ProfileImageUpdate> => {
  let readyToCommit = false;

  try {
    return await prisma.$transaction(
      async (tx) => {
        // A concurrent registration must read the previous key after it acquires the lock.
        const [previous] = await tx.$queryRaw<{ imageKey: string | null }[]>`
          SELECT "imageKey" FROM "User" WHERE id = ${userId} FOR UPDATE
        `;
        if (!previous) return { rejection: new Error("Profile image update user not found") };

        await tx.user.update({ where: { id: userId }, data: { imageKey }, select: { id: true } });
        readyToCommit = true;
        return { created: previous.imageKey === null };
      },
      { isolationLevel: "ReadCommitted" },
    );
  } catch (error) {
    // After the callback succeeds, a failed commit response may hide a committed update.
    if (readyToCommit) throw error;
    return { rejection: error };
  }
};

export const searchUsers = (query: string, currentUserId: number) =>
  prisma.user.findMany({
    where: {
      id: { not: currentUserId },
      OR: [
        { handle: { contains: query, mode: "insensitive" } },
        { displayName: { contains: query, mode: "insensitive" } },
      ],
    },
    select: {
      handle: true,
      displayName: true,
      profileImage: true,
    },
  });
