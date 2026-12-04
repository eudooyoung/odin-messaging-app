import { z } from "zod";
import { apiFetch } from "@/api/apiFetch.ts";
import { UserFacingError } from "@/api/UserFacingError.ts";
import type { ProfilePhotoCrop } from "./profilePhotoCrop.ts";

const profileImagePath = "/users/me/profile-image";
const headers = { "Content-Type": "application/json" };

const httpUrl = z.url({ protocol: /^https?$/ });
const signedUploadSchema = z.object({ uploadUrl: httpUrl, objectKey: z.string() });
const registeredImageSchema = z.object({ thumbnailUrl: httpUrl, detailUrl: httpUrl });

const stageMessages = {
  presign: "Could not prepare the photo upload.",
  upload: "Could not upload the photo.",
  register: "Could not register the photo.",
};

class ProfileImageRegistrationError extends UserFacingError {
  readonly stage: keyof typeof stageMessages;
  readonly status: number | undefined;

  constructor(stage: keyof typeof stageMessages, status?: number) {
    super(stageMessages[stage]);
    this.stage = stage;
    this.status = status;
  }
}

type Input = {
  userId: number;
  file: File;
  crop: ProfilePhotoCrop;
  signal: AbortSignal;
};

export async function registerProfilePhoto({ userId, file, crop, signal }: Input) {
  signal.throwIfAborted();
  const signedResponse = await apiFetch(`${profileImagePath}/upload-url`, {
    method: "POST",
    headers,
    body: JSON.stringify({ contentType: file.type, size: file.size }),
    signal,
  });
  signal.throwIfAborted();
  if (!signedResponse.ok) throw new ProfileImageRegistrationError("presign", signedResponse.status);

  const { uploadUrl, objectKey } = signedUploadSchema.parse(await signedResponse.json());
  // A cookie refresh or account change can occur before the updated identity reaches the auth query.
  if (!objectKey.startsWith(`uploads/${userId}/`))
    throw new ProfileImageRegistrationError("presign");

  signal.throwIfAborted();
  const uploaded = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
    credentials: "omit",
    redirect: "error",
    signal,
  });
  signal.throwIfAborted();
  if (!uploaded.ok) throw new ProfileImageRegistrationError("upload", uploaded.status);

  const registered = await apiFetch(profileImagePath, {
    method: "PUT",
    headers,
    body: JSON.stringify({ objectKey, crop }),
    signal,
  });
  signal.throwIfAborted();
  if (!registered.ok) throw new ProfileImageRegistrationError("register", registered.status);

  const image = registeredImageSchema.parse(await registered.json());
  signal.throwIfAborted();
  return image;
}
