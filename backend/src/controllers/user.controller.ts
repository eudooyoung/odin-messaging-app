import {
  deleteProfileImageService,
  getProfileImageDetailService,
  getUserProfileService,
  registerProfileImageService,
  searchUsersService,
  updateUserProfileService,
} from "@/services/user.service.js";
import type {
  DeleteProfileImageHandler,
  GetProfileImageDetailHandler,
  GetUserProfileHandler,
  RegisterProfileImageHandler,
  SearchUsersHandler,
  UpdateUserProfileHandler,
} from "@/types/handler.types.js";

export const getUserProfileController: GetUserProfileHandler = async (req, res) => {
  const userProfile = await getUserProfileService(req.params.handle);

  res.status(200).json(userProfile);
};

export const getProfileImageDetailController: GetProfileImageDetailHandler = async (_req, res) => {
  const detail = await getProfileImageDetailService(res.locals.handle);
  res.status(200).json(detail);
};

export const updateUserProfileController: UpdateUserProfileHandler = async (req, res) => {
  const userProfile = await updateUserProfileService(res.locals.userId, req.body);

  res.status(200).json(userProfile);
};

export const searchUsersController: SearchUsersHandler = async (_req, res) => {
  const users = await searchUsersService(res.locals.query, res.locals.userId);

  res.status(200).json(users);
};

export const registerProfileImageController: RegisterProfileImageHandler = async (req, res) => {
  const { created, thumbnailUrl } = await registerProfileImageService(res.locals.userId, req.body);
  res.status(created ? 201 : 200).json({ thumbnailUrl });
};

export const deleteProfileImageController: DeleteProfileImageHandler = async (_req, res) => {
  await deleteProfileImageService(res.locals.userId);
  res.status(204).end();
};
