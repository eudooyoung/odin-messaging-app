import {
  createProfileImageUploadUrlController,
  getUserProfileController,
  searchUsersController,
  updateUserProfileController,
} from "@/controllers/user.controller.js";
import { authenticateAccessToken } from "@/middleware/accessToken.authentication.middleware.js";
import { validateCreateProfileImageUploadUrl } from "@/middleware/getProfileImageUploadUrl.validation.middleware";
import { validateSearchUsers } from "@/middleware/searchUsers.validation.middleware.js";
import { validateUpdateUserProfile } from "@/middleware/updateUserProfile.validation.middleware.js";
import { Router } from "express";

const userRouter = Router();

userRouter.patch(
  "/me",
  authenticateAccessToken,
  validateUpdateUserProfile,
  updateUserProfileController,
);
userRouter.post(
  "/me/profile-image/upload-url",
  authenticateAccessToken,
  validateCreateProfileImageUploadUrl,
  createProfileImageUploadUrlController,
);
userRouter.get("/", authenticateAccessToken, validateSearchUsers, searchUsersController);
userRouter.get("/:handle", authenticateAccessToken, getUserProfileController);

export default userRouter;
