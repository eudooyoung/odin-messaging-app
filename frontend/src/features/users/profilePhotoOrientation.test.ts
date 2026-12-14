import { describe, expect, it, vi } from "vitest";
import { normalizeWebpOrientation } from "./profilePhotoOrientation.ts";
import { validateProfilePhoto } from "./validateProfilePhoto.ts";

function webpWithExif(orientation: number, littleEndian: boolean, useExifPrefix: boolean) {
  const exifOffset = 30;
  const tiff = exifOffset + (useExifPrefix ? 6 : 0);
  const result = new Uint8Array(tiff + 26);
  const output = new DataView(result.buffer);
  result.set([82, 73, 70, 70], 0); // RIFF
  output.setUint32(4, result.length - 8, true);
  result.set([87, 69, 66, 80], 8); // WEBP
  result.set([74, 85, 78, 75, 1, 0, 0, 0, 127, 0], 12); // Odd-sized chunk and padding.
  result.set([69, 88, 73, 70], 22); // EXIF
  output.setUint32(26, result.length - exifOffset, true);
  if (useExifPrefix) result.set([69, 120, 105, 102, 0, 0], exifOffset);
  output.setUint16(tiff, littleEndian ? 0x4949 : 0x4d4d);
  output.setUint16(tiff + 2, 42, littleEndian);
  output.setUint32(tiff + 4, 8, littleEndian);
  output.setUint16(tiff + 8, 1, littleEndian);
  output.setUint16(tiff + 10, 0x0112, littleEndian);
  output.setUint16(tiff + 12, 3, littleEndian);
  output.setUint32(tiff + 14, 1, littleEndian);
  output.setUint16(tiff + 18, orientation, littleEndian);
  return result;
}

describe("normalizeWebpOrientation", () => {
  it.each([
    { orientation: 2, littleEndian: true, prefix: false },
    { orientation: 6, littleEndian: false, prefix: true },
    { orientation: 7, littleEndian: true, prefix: true },
    { orientation: 8, littleEndian: false, prefix: false },
  ])(
    "reads orientation $orientation and neutralizes the metadata for decoding",
    ({ orientation, littleEndian, prefix }) => {
      const bytes = webpWithExif(orientation, littleEndian, prefix);

      expect(normalizeWebpOrientation(bytes.buffer)).toBe(orientation);
      expect(bytes).toEqual(webpWithExif(1, littleEndian, prefix));
    },
  );

  it("ignores a truncated EXIF chunk", () => {
    const truncated = webpWithExif(6, true, false).slice(0, -14);
    const before = truncated.slice();

    expect(normalizeWebpOrientation(truncated.buffer)).toBe(1);
    expect(truncated).toEqual(before);
  });
});

it.each(["image/webp", "image/jpeg"])(
  "decodes a neutral WebP copy and preserves the original bytes for MIME %s",
  async (type) => {
    const original = webpWithExif(6, true, false);
    const file = new File([original], "portrait.webp", { type });
    const decode = vi.fn<(blob: Blob) => Promise<ImageBitmap>>().mockResolvedValue({
      width: 600,
      height: 400,
    } as ImageBitmap);
    vi.stubGlobal("createImageBitmap", decode);

    try {
      const photo = await validateProfilePhoto(file);

      expect(photo).toMatchObject({ image: { width: 400, height: 600 } });
      const [source] = decode.mock.calls[0];
      expect(new Uint8Array(await source.arrayBuffer())).toEqual(webpWithExif(1, true, false));
      expect(new Uint8Array(await file.arrayBuffer())).toEqual(original);
    } finally {
      vi.unstubAllGlobals();
    }
  },
);
