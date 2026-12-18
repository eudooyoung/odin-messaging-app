import isAnimated from "is-animated";
import {
  normalizeWebpOrientation,
  orientProfilePhoto,
  type ProfilePhotoImage,
} from "./profilePhotoOrientation.ts";

const allowedImageTypes = ["image/jpeg", "image/png", "image/apng", "image/webp"];

export const profilePhotoAccept = allowedImageTypes.join(",");

const maxFileSize = 5 * 1024 * 1024;
const maxPixels = 25_000_000;
const invalidFormat = "Choose a JPEG, PNG, or WebP image.";
const invalidImage = "This photo could not be opened. Choose another image.";
const pngAnimationControl = 0x6163544c; // acTL
const pngFrameControl = 0x6663544c; // fcTL
const pngFrameData = 0x66644154; // fdAT
const pngImageEnd = 0x49454e44; // IEND

function getApngFrameCount(bytes: ArrayBuffer): number | undefined {
  const view = new DataView(bytes);
  if (view.byteLength < 8 || view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a) {
    return;
  }

  // Match the backend's acTL check. The default image does not always count as a frame.
  for (let offset = 8; offset + 12 <= view.byteLength;) {
    const length = view.getUint32(offset);
    const end = offset + 12 + length;
    if (end > view.byteLength) return;

    const type = view.getUint32(offset + 4);
    if (type === pngAnimationControl && length === 8) return view.getUint32(offset + 8);
    if (type === 0x49444154 || type === pngImageEnd) return; // IDAT or IEND
    offset = end;
  }
}

function createDefaultPngPreview(bytes: ArrayBuffer): Blob | undefined {
  const view = new DataView(bytes);
  const original = new Uint8Array(bytes);
  const preview = new Uint8Array(original.length);
  preview.set(original.subarray(0, 8));
  let written = 8;

  // Chromium can decode the animation frame instead of the default PNG image used by Sharp.
  for (let offset = 8; offset + 12 <= original.length;) {
    const end = offset + 12 + view.getUint32(offset);
    if (end > original.length) return;

    const type = view.getUint32(offset + 4);
    if (type !== pngAnimationControl && type !== pngFrameControl && type !== pngFrameData) {
      preview.set(original.subarray(offset, end), written);
      written += end - offset;
    }
    if (type === pngImageEnd)
      return new Blob([preview.subarray(0, written)], { type: "image/png" });
    offset = end;
  }
}

export async function validateProfilePhoto(
  file: File,
): Promise<{ error: string } | { image: ProfilePhotoImage }> {
  if (!allowedImageTypes.includes(file.type)) return { error: invalidFormat };
  if (file.size === 0) return { error: "Choose a photo that is not empty." };
  if (file.size > maxFileSize) return { error: "Choose a photo that is 5 MB or smaller." };

  try {
    const bytes = await file.arrayBuffer();
    const frameCount = getApngFrameCount(bytes);
    if (frameCount === undefined ? isAnimated(bytes) : frameCount > 1) {
      return { error: "Choose a photo without animation." };
    }

    const orientation = normalizeWebpOrientation(bytes);
    let source: Blob = file;
    if (frameCount === 1) {
      const preview = createDefaultPngPreview(bytes);
      if (!preview) return { error: invalidImage };
      source = preview;
    } else if (orientation !== 1) {
      // Decode WebP with neutral EXIF and apply the orientation on the canvas.
      source = new Blob([bytes], { type: "image/webp" });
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
