import {
  normalizeWebpOrientation,
  orientProfilePhoto,
  type ProfilePhotoImage,
} from "./profilePhotoOrientation.ts";

const imageSignatures = {
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  "image/webp": [0x52, 0x49, 0x46, 0x46],
} as const;

export const profilePhotoAccept = Object.keys(imageSignatures).join(",");

const maxFileSize = 5 * 1024 * 1024;
const maxPixels = 25_000_000;
const invalidFormat = "Choose a JPEG, PNG, or WebP image.";
const invalidImage = "This photo could not be opened. Choose another image.";

export async function validateProfilePhoto(
  file: File,
): Promise<{ error: string } | { image: ProfilePhotoImage }> {
  const signature = Object.hasOwn(imageSignatures, file.type)
    ? imageSignatures[file.type as keyof typeof imageSignatures]
    : undefined;

  if (!signature) return { error: invalidFormat };
  if (file.size === 0) return { error: "Choose a photo that is not empty." };
  if (file.size > maxFileSize) return { error: "Choose a photo that is 5 MB or smaller." };

  try {
    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (
      !signature.every((byte, index) => header[index] === byte) ||
      (file.type === "image/webp" && String.fromCharCode(...header.subarray(8, 12)) !== "WEBP")
    ) {
      return { error: invalidFormat };
    }

    let source: Blob = file;
    let orientation = 1;
    if (file.type === "image/webp") {
      // Neutralize orientation in the preview copy so every decoder sees raw pixels.
      // Keep the original file and apply the same EXIF transform as the server.
      const bytes = await file.arrayBuffer();
      orientation = normalizeWebpOrientation(bytes);
      if (orientation !== 1) source = new Blob([bytes], { type: file.type });
    }

    const bitmap = await createImageBitmap(source, { imageOrientation: "from-image" });
    const pixels = bitmap.width * bitmap.height;
    if (pixels > maxPixels || pixels === 0) {
      bitmap.close();
      return {
        error: pixels === 0 ? invalidImage : "Choose a photo with 25 million pixels or fewer.",
      };
    }
    return { image: orientProfilePhoto(bitmap, orientation) };
  } catch {
    return { error: invalidImage };
  }
}
