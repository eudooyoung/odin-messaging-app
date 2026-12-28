import { processCenteredProfileImage, processProfileImage } from "@/services/user.service.js";
import { crc32, deflateSync } from "node:zlib";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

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

const uint32 = (value: number) => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
};

const pngChunk = (type: string, data = Buffer.alloc(0)) => {
  const payload = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([uint32(data.length), payload, uint32(crc32(payload))]);
};

const createApng = (frameCount: 1 | 2, defaultIsFrame = true) => {
  const frameControl = (sequence: number) => {
    const control = Buffer.alloc(26);
    control.writeUInt32BE(sequence);
    control.writeUInt32BE(2, 4);
    control.writeUInt32BE(1, 8);
    control.writeUInt16BE(1, 20);
    control.writeUInt16BE(10, 22);
    return pngChunk("fcTL", control);
  };
  const header = Buffer.concat([uint32(2), uint32(1), Buffer.from([8, 2, 0, 0, 0])]);
  const chunks = [
    Buffer.from("89504e470d0a1a0a", "hex"),
    pngChunk("IHDR", header),
    pngChunk("acTL", Buffer.concat([uint32(frameCount), uint32(0)])),
  ];
  if (defaultIsFrame) chunks.push(frameControl(0));
  chunks.push(pngChunk("IDAT", deflateSync(Buffer.from([0, 255, 0, 0, 255, 0, 0]))));
  if (frameCount === 2 || !defaultIsFrame) {
    const sequence = defaultIsFrame ? 1 : 0;
    chunks.push(frameControl(sequence));
    if (frameCount === 2) chunks.push(pngChunk("tEXt", Buffer.from("Note\0second frame")));
    const pixels = deflateSync(Buffer.from([0, 0, 0, 255, 0, 0, 255]));
    chunks.push(pngChunk("fdAT", Buffer.concat([uint32(sequence + 1), pixels])));
  }
  return Buffer.concat([...chunks, pngChunk("IEND")]);
};

const createSolidImage = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#fff" } });

const processImage = (image: Buffer, crop = { x: 0, y: 0, size: 128 }) =>
  processProfileImage({ image, cropX: crop.x, cropY: crop.y, cropSize: crop.size });

describe("profile image processing", () => {
  it.each([1, 6])("centers the legacy square after EXIF orientation %i", async (orientation) => {
    const image = await sharp({
      create: { width: 300, height: 100, channels: 3, background: palette.red },
    })
      .composite([
        {
          input: { create: { width: 100, height: 100, channels: 3, background: palette.green } },
          left: 100,
          top: 0,
        },
      ])
      .withMetadata({ orientation })
      .jpeg()
      .toBuffer();
    const { thumbnail, detail } = await processCenteredProfileImage(image);
    await expectPixelColors(
      thumbnail,
      [8, 120].map((x) => ({ x, y: x, color: palette.green })),
    );
    expect(await sharp(detail).metadata()).toMatchObject(
      orientation === 1 ? { width: 300, height: 100 } : { width: 100, height: 300 },
    );
  });

  it("uses both user-specified crop offsets before resizing the thumbnail", async () => {
    const input = await createQuadrantImage().png().toBuffer();
    const { thumbnail } = await processImage(input, { x: 116, y: 25, size: 192 });

    expect(await sharp(thumbnail).metadata()).toMatchObject({
      format: "webp",
      width: 128,
      height: 128,
    });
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
      size: 128,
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

  it("applies EXIF reflection before cropping and keeps the small detail at its original size", async () => {
    const input = await createQuadrantImage().withMetadata({ orientation: 2 }).jpeg().toBuffer();
    const { thumbnail, detail } = await processImage(input);

    expect(await sharp(detail).metadata()).toMatchObject({
      format: "webp",
      width: 384,
      height: 256,
    });
    await expectPixelColors(thumbnail, [{ x: 64, y: 64, color: palette.green }]);
    await expectPixelColors(detail, [{ x: 64, y: 64, color: palette.green }]);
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

  it.each([true, false])(
    "accepts single-frame APNG (default image is frame: %s)",
    async (defaultIsFrame) => {
      const { detail } = await processImage(createApng(1, defaultIsFrame), { x: 1, y: 0, size: 1 });
      expect(await sharp(detail).metadata()).toMatchObject({ format: "webp", width: 2, height: 1 });
    },
  );

  it("accepts a PNG at the 25 million pixel boundary", async () => {
    const input = await createSolidImage(5000, 5000).png().toBuffer();
    const { detail } = await processImage(input);
    expect(await sharp(detail).metadata()).toMatchObject({ width: 2048, height: 2048 });
  });

  it.each([
    ["empty input", () => Buffer.alloc(0)],
    ["an unsupported GIF", () => createSolidImage(256, 256).gif().toBuffer()],
    [
      "a truncated JPEG",
      async () => (await createQuadrantImage().jpeg().toBuffer()).subarray(0, -100),
    ],
    ["a PNG above 25 million pixels", () => createSolidImage(5001, 5000).png().toBuffer()],
    [
      "a multi-frame APNG with an ancillary chunk between frame control and data",
      () => createApng(2),
    ],
    [
      "animated WebP",
      () =>
        sharp(Buffer.from([255, 0, 0, 0, 0, 255]), {
          raw: { width: 1, height: 2, channels: 3, pageHeight: 1 },
        })
          .webp({ delay: [100, 100] })
          .toBuffer(),
    ],
  ] as const)("rejects %s with 400", async (_label, makeImage) => {
    const input = await makeImage();
    await expect(processImage(input, { x: 0, y: 0, size: 1 })).rejects.toMatchObject({
      statusCode: 400,
      code: "INVALID_IMAGE_REQUEST",
    });
  });

  it.each([
    { x: 129, y: 0, size: 128 },
    { x: 0, y: 257, size: 128 },
  ])("rejects a crop outside the oriented image at ($x, $y)", async (crop) => {
    const input = await createQuadrantImage().withMetadata({ orientation: 6 }).jpeg().toBuffer();
    await expect(processImage(input, crop)).rejects.toMatchObject({
      statusCode: 400,
      message: "Crop is outside the image bounds",
    });
  });
});
