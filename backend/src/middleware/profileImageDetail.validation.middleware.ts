import NotFoundError from "@/errors/notFoundError.js";
import { profileImageDetailParamsSchema } from "@/schemas/user.schema.js";
import type { GetProfileImageDetailHandler } from "@/types/handler.types.js";

export const validateProfileImageDetailParams: GetProfileImageDetailHandler = (req, res, next) => {
  const result = profileImageDetailParamsSchema.safeParse(req.params);
  if (!result.success) return next(new NotFoundError("User not found", "USER_NOT_FOUND"));

  res.locals.handle = result.data.handle;
  next();
};
