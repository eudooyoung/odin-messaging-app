import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/api/apiFetch.ts";
import { registerProfilePhoto } from "./registerProfilePhoto.ts";

vi.mock("@/api/apiFetch.ts", () => ({ apiFetch: vi.fn() }));

const file = new File(["original"], "photo.png", { type: "image/png" });
const crop = { x: 12, y: 32, width: 128, height: 128 };
const uploadUrl = "http://127.0.0.1:9000/upload?signature=test";
const objectKey = "uploads/7/44444444-4444-4444-8444-444444444444";
const result = {
  thumbnailUrl: "https://cdn.example.test/thumbnail.webp",
  detailUrl: "https://cdn.example.test/detail.webp",
};

const setup = () => {
  const controller = new AbortController();
  const input = { userId: 7, file, crop, signal: controller.signal };
  const fetchUpload = vi.fn<typeof fetch>().mockResolvedValue(new Response());
  vi.stubGlobal("fetch", fetchUpload);
  return { controller, input, fetchUpload };
};

beforeEach(() => vi.mocked(apiFetch).mockReset());
afterEach(() => vi.unstubAllGlobals());

describe("registerProfilePhoto", () => {
  it("sends the original bytes to the signed URL without cookies and registers the issued key", async () => {
    const { input, fetchUpload } = setup();
    vi.mocked(apiFetch)
      .mockResolvedValueOnce(Response.json({ uploadUrl, objectKey }))
      .mockImplementationOnce(async () => {
        expect(fetchUpload).toHaveBeenCalledOnce();
        return Response.json(result);
      });

    await expect(registerProfilePhoto(input)).resolves.toEqual(result);
    expect(apiFetch).toHaveBeenNthCalledWith(1, "/users/me/profile-image/upload-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contentType: file.type, size: file.size }),
      signal: input.signal,
    });
    expect(fetchUpload).toHaveBeenCalledWith(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
      credentials: "omit",
      redirect: "error",
      signal: input.signal,
    });
    expect(apiFetch).toHaveBeenNthCalledWith(2, "/users/me/profile-image", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ objectKey, crop }),
      signal: input.signal,
    });
  });

  it.each([
    { stage: "presign", status: 400 },
    { stage: "presign", status: 401 },
    { stage: "upload", status: 403 },
    { stage: "register", status: 404 },
    { stage: "register", status: 409 },
    { stage: "register", status: 422 },
    { stage: "register", status: 500 },
  ])("stops at HTTP $status from $stage without retrying", async ({ stage, status }) => {
    const { input, fetchUpload } = setup();
    const failure = new Response(null, { status });
    vi.mocked(apiFetch)
      .mockResolvedValueOnce(
        stage === "presign" ? failure : Response.json({ uploadUrl, objectKey }),
      )
      .mockResolvedValueOnce(failure);
    if (stage === "upload") fetchUpload.mockResolvedValueOnce(failure);

    await expect(registerProfilePhoto(input)).rejects.toMatchObject({ stage, status });
    expect(apiFetch).toHaveBeenCalledTimes(stage === "register" ? 2 : 1);
    expect(fetchUpload).toHaveBeenCalledTimes(stage === "presign" ? 0 : 1);
  });

  it("rejects a URL issued for a different user before sending the file", async () => {
    const { input, fetchUpload } = setup();
    vi.mocked(apiFetch).mockResolvedValueOnce(
      Response.json({ uploadUrl, objectKey: objectKey.replace("uploads/7/", "uploads/8/") }),
    );

    await expect(registerProfilePhoto(input)).rejects.toMatchObject({ stage: "presign" });
    expect(fetchUpload).not.toHaveBeenCalled();
    expect(apiFetch).toHaveBeenCalledOnce();
  });

  it("does not register if cancellation races with a successful S3 response", async () => {
    const { input, controller, fetchUpload } = setup();
    vi.mocked(apiFetch).mockResolvedValueOnce(Response.json({ uploadUrl, objectKey }));
    fetchUpload.mockImplementationOnce(async () => {
      controller.abort();
      return new Response();
    });

    await expect(registerProfilePhoto(input)).rejects.toMatchObject({ name: "AbortError" });
    expect(apiFetch).toHaveBeenCalledOnce();
  });
});
