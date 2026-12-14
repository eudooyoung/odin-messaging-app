import { createApp } from "@/app.js";
import { env } from "@/config/env.config.js";
import { registerProfileImageController } from "@/controllers/user.controller.js";
import { createAccessTokenCookie } from "@/tests/helpers/createAccessTokenCookie.js";
import sharp from "sharp";
import request, { type Test } from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/controllers/user.controller.js", async (importOriginal) => {
  const controllers = await importOriginal<typeof import("@/controllers/user.controller.js")>();
  return {
    ...controllers,
    registerProfileImageController: vi.fn(controllers.registerProfileImageController),
  };
});

const maxImageSize = 5 * 1024 ** 2;
const userId = 37;
const image = Buffer.from([0, 255, 32, 7]);
const crop = { cropX: "0", cropY: "17", cropSize: "1" };
const invalidRequest = {
  error: { message: "Invalid image request", code: "INVALID_IMAGE_REQUEST" },
};
const invalidCredentials = {
  error: { message: "Invalid credentials", code: "INVALID_CREDENTIALS" },
};

const put = (cookie: string | null = createAccessTokenCookie(userId)) => {
  const test = request(createApp())
    .put("/users/me/profile-image")
    .set("Origin", env.frontendOrigin);
  return cookie === null ? test : test.set("Cookie", cookie);
};

const attachImage = (test: Test, bytes = image, name = "image") =>
  test.attach(name, bytes, { filename: "photo.bin", contentType: "application/octet-stream" });

const addCrop = (test: Test, fields: Partial<typeof crop> = crop) => {
  for (const [key, value] of Object.entries(fields)) test.field(key, value);
  return test;
};

const downstream = vi.mocked(registerProfileImageController);

describe("PUT /users/me/profile-image multipart request", () => {
  beforeEach(() => {
    downstream.mockReset();
  });

  it.each([
    { size: "a small file", bytes: image },
    { size: "a file of exactly 5 MiB", bytes: Buffer.alloc(maxImageSize) },
  ])("passes $size and normalized coordinates to the controller", async ({ bytes }) => {
    downstream.mockImplementationOnce((_req, res) => {
      res.status(204).end();
    });

    await addCrop(attachImage(put(), bytes)).expect(204);

    const [req, res] = downstream.mock.calls[0]!;
    expect(res.locals.userId).toBe(userId);
    expect(req.body.image.equals(bytes)).toBe(true);
    expect(req.body).toMatchObject({ cropX: 0, cropY: 17, cropSize: 1 });
  });

  it("reports that multipart registration is not yet implemented after processing a PNG", async () => {
    const png = await sharp({ create: { width: 24, height: 24, channels: 3, background: "red" } })
      .png()
      .toBuffer();

    await attachImage(addCrop(put()), png).expect(501, {
      error: { message: "Multipart profile image registration is not implemented" },
    });
  });

  it("rejects a non-image payload after multipart validation", async () => {
    await attachImage(addCrop(put())).expect(400, {
      error: { message: "Invalid profile image", code: "INVALID_IMAGE_REQUEST" },
    });
  });

  it("rejects an unsupported image even if it is labeled JPEG", async () => {
    const gif = await sharp({ create: { width: 24, height: 24, channels: 3, background: "red" } })
      .gif()
      .toBuffer();

    await addCrop(put())
      .attach("image", gif, { filename: "photo.jpg", contentType: "image/jpeg" })
      .expect(400, {
        error: { message: "Unsupported image format", code: "INVALID_IMAGE_REQUEST" },
      });
  });

  it("returns the common 500 response when the controller throws unexpectedly", async () => {
    downstream.mockImplementationOnce(() => {
      throw new Error("Unexpected internal failure");
    });

    await attachImage(addCrop(put())).expect(500, { error: { message: "Internal Server Error" } });
  });

  it("authenticates before rejecting an oversized file", async () => {
    await attachImage(addCrop(put(null)), Buffer.alloc(maxImageSize + 1)).expect(
      401,
      invalidCredentials,
    );
    expect(downstream).not.toHaveBeenCalled();
  });

  it("authenticates before parsing a malformed multipart request", async () => {
    await put("accessToken=invalid")
      .set("Content-Type", "multipart/form-data")
      .send("missing boundary")
      .expect(401, invalidCredentials);
    expect(downstream).not.toHaveBeenCalled();
  });

  it("rejects a file one byte over the limit with the common 413 response", async () => {
    await attachImage(addCrop(put()), Buffer.alloc(maxImageSize + 1)).expect(413, {
      error: { message: "Payload Too Large" },
    });
    expect(downstream).not.toHaveBeenCalled();
  });

  it.each([
    ["plain text", () => put().type("text/plain").send("hello")],
    ["JSON registration fields", () => put().send(crop)],
    ["missing boundary", () => put().set("Content-Type", "multipart/form-data").send("missing")],
    [
      "incomplete multipart body",
      () =>
        put()
          .set("Content-Type", "multipart/form-data; boundary=test")
          .send('--test\r\nContent-Disposition: form-data; name="cropX"\r\n\r\n0'),
    ],
    ["missing image", () => addCrop(put())],
    ["image supplied as text", () => addCrop(put()).field("image", "text")],
    ["incorrect file field", () => attachImage(addCrop(put()), image, "other")],
    ["duplicated image", () => attachImage(attachImage(addCrop(put())))],
    ["missing coordinate", () => attachImage(addCrop(put(), { cropY: "0", cropSize: "1" }))],
    ["duplicate coordinate", () => attachImage(addCrop(put()).field("cropX", "1"))],
    [
      "duplicate in place of a required coordinate",
      () => attachImage(addCrop(put(), { cropX: "0", cropSize: "1" }).field("cropX", "1")),
    ],
    ["unexpected field", () => attachImage(addCrop(put()).field("extra", "1"))],
    [
      "array field",
      () => attachImage(addCrop(put(), { cropY: "0", cropSize: "1" }).field("cropX[]", "0")),
    ],
  ] as const)("returns 400 for %s", async (_reason, buildRequest) => {
    await buildRequest().expect(400, invalidRequest);
    expect(downstream).not.toHaveBeenCalled();
  });

  it.each([
    ["cropX", "-1"],
    ["cropY", "-1"],
    ["cropSize", "0"],
    ["cropX", ""],
    ["cropX", "1.0"],
    ["cropX", "1e2"],
    ["cropX", "0x10"],
    ["cropX", " 1"],
    ["cropX", "1\n"],
    ["cropX", "9007199254740992"],
  ])("returns 400 for %s with value %j", async (field, value) => {
    await attachImage(addCrop(put(), { ...crop, [field]: value })).expect(400, invalidRequest);
    expect(downstream).not.toHaveBeenCalled();
  });
});
