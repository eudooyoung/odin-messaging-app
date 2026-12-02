import BadRequestError from "@/errors/badRequestError";
import { uploadProfileImageSchema } from "@/schemas/user.schema";
import type { UploadProfileImageHandler } from "@/types/handler.types";

export const validateUploadProfileImage: UploadProfileImageHandler = (req, _res, next) => {
  const result = uploadProfileImageSchema.safeParse(req.body);

  if (!result.success) {
    return next(new BadRequestError("Invalid image request", "INVALID_IMAGE_REQUEST"));
  }

  req.body = result.data;
  next();
};
