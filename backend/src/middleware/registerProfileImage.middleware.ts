import BadRequestError from "@/errors/badRequestError.js";
import PayloadTooLargeError from "@/errors/payloadTooLargeError.js";
import { registerProfileImageFieldsSchema } from "@/schemas/user.schema.js";
import type { RegisterProfileImageInput } from "@/types/api.types.js";
import type { RequestHandler } from "express";
import multer from "multer";

const parseMultipart = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 ** 2, files: 1, fields: 3, fieldNestingDepth: 0 },
}).single("image");

// Multer passes multipart syntax errors from Busboy through without an error code.
const multipartSyntaxErrors = new Set([
  "Malformed content type",
  "Multipart: Boundary not found",
  "Malformed part header",
  "Unexpected end of form",
  "Unexpected end of file",
]);

const invalidImageRequest = () =>
  new BadRequestError("Invalid image request", "INVALID_IMAGE_REQUEST");

export const parseProfileImageMultipart: RequestHandler = (req, res, next) => {
  if (!req.is("multipart/form-data")) return next(invalidImageRequest());

  parseMultipart(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      return next(
        error.code === "LIMIT_FILE_SIZE" ? new PayloadTooLargeError() : invalidImageRequest(),
      );
    }
    if (error instanceof Error && multipartSyntaxErrors.has(error.message)) {
      return next(invalidImageRequest());
    }

    next(error);
  });
};

export const validateRegisterProfileImage: RequestHandler = (req, _res, next) => {
  const image = req.file?.buffer;
  const fields = registerProfileImageFieldsSchema.safeParse(req.body);
  if (!image || !fields.success) return next(invalidImageRequest());

  const input: RegisterProfileImageInput = { image, ...fields.data };
  req.body = input;
  next();
};
