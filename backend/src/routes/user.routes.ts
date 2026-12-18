import {
  deleteProfileImageController,
  getProfileImageDetailController,
  getUserProfileController,
  registerProfileImageController,
  searchUsersController,
  updateUserProfileController,
} from "@/controllers/user.controller.js";
import { authenticateAccessToken } from "@/middleware/accessToken.authentication.middleware.js";
import { validateProfileImageDetailParams } from "@/middleware/profileImageDetail.validation.middleware.js";
import {
  parseProfileImageMultipart,
  validateRegisterProfileImage,
} from "@/middleware/registerProfileImage.middleware.js";
import { validateSearchUsers } from "@/middleware/searchUsers.validation.middleware.js";
import { validateUpdateUserProfile } from "@/middleware/updateUserProfile.validation.middleware.js";
import { Router } from "express";

const userRouter = Router();

userRouter
  .patch("/me", authenticateAccessToken, validateUpdateUserProfile, updateUserProfileController)
  .put(
    "/me/profile-image",
    authenticateAccessToken,
    parseProfileImageMultipart,
    validateRegisterProfileImage,
    registerProfileImageController,
  )
  .delete("/me/profile-image", authenticateAccessToken, deleteProfileImageController)
  .get("/", authenticateAccessToken, validateSearchUsers, searchUsersController)
  .get(
    "/:handle/profile-image/detail",
    authenticateAccessToken,
    validateProfileImageDetailParams,
    getProfileImageDetailController,
  )
  .get("/:handle", authenticateAccessToken, getUserProfileController);

export default userRouter;
