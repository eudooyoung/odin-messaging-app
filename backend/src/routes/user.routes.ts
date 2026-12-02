import {
  createProfileImageUploadUrlController,
  getUserProfileController,
  searchUsersController,
  updateUserProfileController,
  uploadProfileImageController,
} from "@/controllers/user.controller.js";
import { authenticateAccessToken } from "@/middleware/accessToken.authentication.middleware.js";
import { validateCreateProfileImageUploadUrl } from "@/middleware/getProfileImageUploadUrl.validation.middleware";
import { validateUploadProfileImage } from "@/middleware/uploadProfileImage.validation.middleware";
import { validateSearchUsers } from "@/middleware/searchUsers.validation.middleware.js";
import { validateUpdateUserProfile } from "@/middleware/updateUserProfile.validation.middleware.js";
import { Router } from "express";

const userRouter = Router();

userRouter
  .patch("/me", authenticateAccessToken, validateUpdateUserProfile, updateUserProfileController)
  .post(
    "/me/profile-image/upload-url",
    authenticateAccessToken,
    validateCreateProfileImageUploadUrl,
    createProfileImageUploadUrlController,
  )
  .put(
    "/me/profile-image",
    authenticateAccessToken,
    validateUploadProfileImage,
    uploadProfileImageController,
  )
  .get("/", authenticateAccessToken, validateSearchUsers, searchUsersController)
  .get("/:handle", authenticateAccessToken, getUserProfileController);

export default userRouter;
