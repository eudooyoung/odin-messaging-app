import BadRequestError from "@/errors/badRequestError";
import { createProfileImageUploadUrlSchema } from "@/schemas/user.schema";
import type { CreateProfileImageUploadUrlHandler } from "@/types/handler.types";

export const validateCreateProfileImageUploadUrl: CreateProfileImageUploadUrlHandler = (
  req,
  _res,
  next,
) => {
  const result = createProfileImageUploadUrlSchema.safeParse(req.body);

  if (!result.success) {
    return next(new BadRequestError("Invalid image request", "INVALID_IMAGE_REQUEST"));
  }

  req.body = result.data;
  next();
};
