import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateProfilePhoto } from "./validateProfilePhoto.ts";

const maxFileSize = 5 * 1024 * 1024;
const formatError = "Choose a JPEG, PNG, or WebP image.";
const decodeError = "This photo could not be opened. Choose another image.";
const animationError = "Choose a photo without animation.";

const staticPng =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGP4z8Dwn4EBAAj+Af9IxWaQAAAAAElFTkSuQmCC";
const apngDefaultFrame =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAACGFjVEwAAAABAAAAALQt6aAAAAAaZmNUTAAAAAAAAAACAAAAAQAAAAAAAAAAAAEACgAA+Sm2eQAAAA9JREFUeJxj+M/A8J+BAQAI/gH/SMVmkAAAAABJRU5ErkJggg==";
const apngSeparateDefault =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAACGFjVEwAAAABAAAAALQt6aAAAAAPSURBVHicY/jPwPCfgQEACP4B/0jFZpAAAAAaZmNUTAAAAAAAAAACAAAAAQAAAAAAAAAAAAEACgAA+Sm2eQAAABFmZEFUAAAAAXicY2Bg+A9EAAUCAf+uRh09AAAAAElFTkSuQmCC";
// The two-frame fixture places a tEXt chunk between fcTL and fdAT.
const multiFrameApng =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAACGFjVEwAAAACAAAAAPONk3AAAAAaZmNUTAAAAAAAAAACAAAAAQAAAAAAAAAAAAEACgAA+Sm2eQAAAA9JREFUeJxj+M/A8J+BAQAI/gH/SMVmkAAAABpmY1RMAAAAAQAAAAIAAAABAAAAAAAAAAAAAQAKAABiWlytAAAAEXRFWHROb3RlAHNlY29uZCBmcmFtZdpN56AAAAARZmRBVAAAAAJ4nGNgYPgPRAAFAgH/0ic45gAAAABJRU5ErkJggg==";
const imageFile = (encoded: string, type = "image/png") =>
  new File([Uint8Array.from(atob(encoded), (byte) => byte.charCodeAt(0))], "photo", { type });

const animatedWebp =
  "UklGRsIAAABXRUJQVlA4WAoAAAACAAAAAAAAAAAAQU5JTQYAAAD/////AABBTk1GSAAAAAAAAAAAAAAAAAAAAGQAAAJWUDggMAAAANABAJ0BKgEAAQABQCYloAJ0ugH4AAOwAP7y63/82BXNc+/3/9Lg/S4P0uD/0pAAAEFOTUZGAAAAAAAAAAAAAAAAAAAAZAAAAFZQOCAuAAAAlAEAnQEqAQABAAAAJiWgAnS6AAOYAP77VeP/pcH/0uD/6XB/6XB/G7LOG6QAAA==";

describe("validateProfilePhoto", () => {
  const decode = vi.fn<typeof createImageBitmap>();
  const close = vi.fn();
  const bitmap = (width: number, height: number): ImageBitmap => ({ width, height, close });

  beforeEach(() => {
    close.mockReset();
    decode.mockReset().mockResolvedValue(bitmap(2, 1));
    vi.stubGlobal("createImageBitmap", decode);
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    { name: "unsupported MIME", type: "image/gif", size: 1, error: formatError },
    { name: "empty MIME", type: "", size: 1, error: formatError },
    { name: "empty file", type: "image/jpeg", size: 0, error: "Choose a photo that is not empty." },
    {
      name: "file one byte over 5 MiB",
      type: "image/jpeg",
      size: maxFileSize + 1,
      error: "Choose a photo that is 5 MB or smaller.",
    },
  ])("rejects $name before decoding", async ({ type, size, error }) => {
    const file = new File([new Uint8Array(size)], "photo", { type });

    await expect(validateProfilePhoto(file)).resolves.toEqual({ error });
    expect(decode).not.toHaveBeenCalled();
  });

  it("uses MIME for the format precheck and allows a file at the byte and pixel limits", async () => {
    const png = imageFile(staticPng);
    const file = new File([png, new Uint8Array(maxFileSize - png.size)], "photo.jpg", {
      type: "image/jpeg",
    });
    decode.mockResolvedValue(bitmap(5000, 5000));

    await expect(validateProfilePhoto(file)).resolves.toMatchObject({
      image: { width: 5000, height: 5000 },
    });
    expect(decode).toHaveBeenCalledWith(file, { imageOrientation: "from-image" });
    expect(close).not.toHaveBeenCalled();
  });

  it("reports a decoding failure for a file with an allowed MIME type", async () => {
    decode.mockRejectedValue(new DOMException("Cannot decode input", "InvalidStateError"));
    const file = new File(["not an image"], "broken.webp", { type: "image/webp" });

    await expect(validateProfilePhoto(file)).resolves.toEqual({ error: decodeError });
    expect(decode).toHaveBeenCalled();
  });

  it.each([
    { width: 5001, error: "Choose a photo with 25 million pixels or fewer." },
    { width: 0, error: decodeError },
  ])("releases decoded bitmaps rejected at width $width", async ({ width, error }) => {
    decode.mockResolvedValue(bitmap(width, 5000));

    await expect(validateProfilePhoto(imageFile(staticPng))).resolves.toEqual({ error });
    expect(close).toHaveBeenCalledOnce();
  });

  it.each([
    { defaultIsFrame: true, type: "image/png" },
    { defaultIsFrame: false, type: "image/png" },
    { defaultIsFrame: false, type: "image/apng" },
  ])(
    "accepts single-frame APNG with MIME $type (default is a frame: $defaultIsFrame)",
    async ({ defaultIsFrame, type }) => {
      const encoded = defaultIsFrame ? apngDefaultFrame : apngSeparateDefault;
      const file = imageFile(encoded, type);

      await expect(validateProfilePhoto(file)).resolves.toMatchObject({
        image: { width: 2, height: 1 },
      });
      const [source, options] = decode.mock.calls[0];
      expect.assert(source instanceof Blob);
      expect(options).toEqual({ imageOrientation: "from-image" });
      expect(source).not.toBe(file);
      expect(source.type).toBe("image/png");
      expect(new Uint8Array(await source.arrayBuffer())).toEqual(
        new Uint8Array(await imageFile(staticPng).arrayBuffer()),
      );
      expect(new Uint8Array(await file.arrayBuffer())).toEqual(
        new Uint8Array(await imageFile(encoded).arrayBuffer()),
      );
    },
  );

  it.each([
    {
      name: "multi-frame APNG with an ancillary chunk",
      file: () => imageFile(multiFrameApng, "image/apng"),
    },
    { name: "multi-frame APNG labeled JPEG", file: () => imageFile(multiFrameApng, "image/jpeg") },
    {
      name: "animated WebP",
      file: () => imageFile(animatedWebp, "image/webp"),
    },
  ])("rejects $name with an animation-specific error before decoding", async ({ file }) => {
    await expect(validateProfilePhoto(file())).resolves.toEqual({ error: animationError });
    expect(decode).not.toHaveBeenCalled();
  });
});
