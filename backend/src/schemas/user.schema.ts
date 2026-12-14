import { z } from "zod";

export const updateUserProfileSchema = z.object({
  handle: z
    .string()
    .min(3)
    .max(30)
    .regex(/^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9_.]+$/)
    .optional(),
  displayName: z.string().trim().min(1).max(50).optional(),
  bio: z.string().trim().max(300).nullable().optional(),
  profileImage: z.string().trim().nullable().optional(),
});

export const searchUsersQuerySchema = z.object({
  query: z.string().trim().min(1).max(50),
});

export const createProfileImageUploadUrlSchema = z.object({
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  size: z
    .number()
    .int()
    .min(1)
    .max(5 * 1024 * 1024),
});

export const uploadProfileImageSchema = z.object({
  objectKey: z
    .string()
    .regex(
      /^uploads\/[1-9][0-9]*\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    ),
  crop: z
    .object({
      x: z.int().nonnegative(),
      y: z.int().nonnegative(),
      width: z.int().positive(),
      height: z.int().positive(),
    })
    .refine(({ width, height }) => width === height),
});

const decimalInteger = z
  .string()
  .regex(/^[0-9]+$/)
  .transform(Number);

export const registerProfileImageFieldsSchema = z.object({
  cropX: decimalInteger.pipe(z.int().nonnegative()),
  cropY: decimalInteger.pipe(z.int().nonnegative()),
  cropSize: decimalInteger.pipe(z.int().positive()),
});
