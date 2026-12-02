import { createCloudfrontSignedUrl } from "@/lib/cloudfront";
import { getObject, putObject } from "@/lib/s3";
import {
  findUserProfileImageState,
  updateUserProfileImage,
} from "@/repositories/user.repository.js";
import { uploadProfileImageService } from "@/services/user.service.js";
import { sdkStreamMixin } from "@smithy/util-stream";
import { Readable } from "node:stream";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/cloudfront", () => ({ createCloudfrontSignedUrl: vi.fn() }));
vi.mock("@/lib/s3", () => ({ getObject: vi.fn(), putObject: vi.fn(), deleteObject: vi.fn() }));
vi.mock("@/repositories/user.repository.js", () => ({
  findUserProfileImageState: vi.fn(),
  updateUserProfileImage: vi.fn(),
}));

const palette = {
  red: { r: 224, g: 32, b: 32 },
  green: { r: 32, g: 224, b: 32 },
  blue: { r: 32, g: 32, b: 224 },
  yellow: { r: 224, g: 224, b: 32 },
};

const createQuadrantImage = () =>
  sharp({ create: { width: 384, height: 256, channels: 3, background: palette.red } }).composite(
    [
      { left: 192, top: 0, background: palette.green },
      { left: 0, top: 128, background: palette.blue },
      { left: 192, top: 128, background: palette.yellow },
    ].map(({ left, top, background }) => ({
      input: { create: { width: 192, height: 128, channels: 3, background } },
      left,
      top,
    })),
  );

const expectPixelColors = async (
  image: Buffer,
  samples: { x: number; y: number; color: (typeof palette)[keyof typeof palette] }[],
) => {
  const { data, info } = await sharp(image)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (const { x, y, color } of samples) {
    const offset = (y * info.width + x) * info.channels;
    for (const [index, channel] of (["r", "g", "b"] as const).entries()) {
      expect(
        Math.abs(data[offset + index]! - color[channel]),
        `pixel (${x}, ${y}), ${channel}`,
      ).toBeLessThanOrEqual(20);
    }
  }
};

describe("profile image processing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findUserProfileImageState).mockResolvedValue({
      profileImageKey: null,
      profileImageVersion: 0,
    });
    vi.mocked(updateUserProfileImage).mockResolvedValue({ count: 1 });
    vi.mocked(createCloudfrontSignedUrl).mockResolvedValue("https://cdn.example.test/image");
  });

  const processImage = async (input: Buffer, crop = { x: 0, y: 0, width: 128, height: 128 }) => {
    const body = sdkStreamMixin(Readable.from(input));
    expect.assert(body instanceof Readable);
    vi.mocked(getObject).mockResolvedValue(body);

    await uploadProfileImageService(1, {
      objectKey: "uploads/1/a90e4338-f3c1-440a-aed8-41d17505cece",
      crop,
    });

    const outputs = vi.mocked(putObject).mock.calls;
    const thumbnail = outputs.find(([key]) => key.endsWith("/thumbnail.webp"))?.[1];
    const detail = outputs.find(([key]) => key.endsWith("/detail.webp"))?.[1];
    expect.assert(thumbnail && detail);
    return { thumbnail, detail };
  };

  it("uses both user-specified crop offsets before resizing the thumbnail", async () => {
    const input = await createQuadrantImage().png().toBuffer();
    const { thumbnail } = await processImage(input, { x: 116, y: 25, width: 192, height: 192 });

    await expectPixelColors(thumbnail, [
      { x: 43, y: 61, color: palette.red },
      { x: 58, y: 61, color: palette.green },
      { x: 43, y: 77, color: palette.blue },
      { x: 58, y: 77, color: palette.yellow },
    ]);
  });

  it.each([
    { orientation: "landscape", width: 3072, height: 1728, result: { width: 2048, height: 1152 } },
    { orientation: "portrait", width: 1728, height: 3072, result: { width: 1152, height: 2048 } },
  ])(
    "limits the long edge of a $orientation WebP to 2048 px while preserving its aspect ratio",
    async ({ width, height, result }) => {
      const input = await sharp({ create: { width, height, channels: 3, background: "#fff" } })
        .webp()
        .toBuffer();
      const { detail } = await processImage(input);

      expect(await sharp(detail).metadata()).toMatchObject(result);
    },
  );

  it("orients a JPEG by its EXIF tag and crops using the oriented coordinates", async () => {
    const input = await createQuadrantImage().withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const { thumbnail, detail } = await processImage(input, {
      x: 128,
      y: 224,
      width: 128,
      height: 128,
    });

    expect(await sharp(detail).metadata()).toMatchObject({ width: 256, height: 384 });
    await expectPixelColors(detail, [
      { x: 64, y: 96, color: palette.blue },
      { x: 192, y: 96, color: palette.red },
      { x: 64, y: 288, color: palette.yellow },
      { x: 192, y: 288, color: palette.green },
    ]);
    await expectPixelColors(thumbnail, [{ x: 64, y: 64, color: palette.green }]);
  });

  it("removes source EXIF, XMP and ICC metadata from both outputs", async () => {
    const input = await sharp({
      create: { width: 256, height: 256, channels: 3, background: "#fff" },
    })
      .withExif({ IFD0: { ImageDescription: "Original profile image" } })
      .withIccProfile("srgb")
      .withXmp(
        '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about=""/></rdf:RDF></x:xmpmeta>',
      )
      .jpeg()
      .toBuffer();
    const original = await sharp(input).metadata();
    expect(original.exif).toBeDefined();
    expect(original.xmp).toBeDefined();
    expect(original.icc).toBeDefined();

    const { thumbnail, detail } = await processImage(input);

    for (const image of [thumbnail, detail]) {
      const metadata = await sharp(image).metadata();
      expect(metadata.exif).toBeUndefined();
      expect(metadata.xmp).toBeUndefined();
      expect(metadata.icc).toBeUndefined();
    }
  });
});
