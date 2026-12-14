import { z } from "zod";
import { apiUpload, type UploadEvent } from "@/api/apiUpload.ts";
import { UserFacingError } from "@/api/UserFacingError.ts";
import type { ProfilePhotoCrop } from "./profilePhotoCrop.ts";

const registrationTimeoutMs = 60_000;
const registeredImageSchema = z.object({ thumbnailUrl: z.url({ protocol: /^https?$/ }) });

export class ProfileImageRegistrationError extends UserFacingError {
  readonly status: number;

  constructor(status: number) {
    super("Could not register the photo.");
    this.status = status;
  }
}

type Input = {
  file: File;
  crop: ProfilePhotoCrop;
  signal?: AbortSignal;
  onUploadEvent?: (event: UploadEvent) => void;
};

export async function registerProfilePhoto({ file, crop, signal, onUploadEvent }: Input) {
  const body = new FormData();
  body.append("image", file);
  body.append("cropX", String(crop.x));
  body.append("cropY", String(crop.y));
  body.append("cropSize", String(crop.width));

  const response = await apiUpload("/users/me/profile-image", {
    method: "PUT",
    timeoutMs: registrationTimeoutMs,
    body,
    signal,
    onUploadEvent,
  });
  if (response.status !== 200 && response.status !== 201) {
    throw new ProfileImageRegistrationError(response.status);
  }

  const image = registeredImageSchema.parse(await response.json());
  signal?.throwIfAborted();
  return image;
}
