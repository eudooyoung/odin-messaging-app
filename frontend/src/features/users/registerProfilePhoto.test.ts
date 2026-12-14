import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/api/apiFetch.ts";
import { createDeferred } from "@/tests/createDeferred.ts";
import { registerProfilePhoto } from "./registerProfilePhoto.ts";

const apiUrl = vi.hoisted(() => {
  const url = "http://localhost:3000";
  vi.stubEnv("VITE_API_URL", url);
  return url;
});

afterAll(() => vi.unstubAllEnvs());
afterEach(() => vi.useRealTimers());

const path = "/users/me/profile-image";
const result = { thumbnailUrl: "https://cdn.example.test/thumbnail.webp?signature=test" };

const registrationInput = () => ({
  file: new File(["original bytes"], "profile.png", { type: "image/png" }),
  crop: { x: 0, y: 17, width: 128, height: 128 },
});

function captureUploads() {
  const uploads: { xhr: XMLHttpRequest; body: FormData }[] = [];
  vi.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(function (
    this: XMLHttpRequest,
    body,
  ) {
    uploads.push({ xhr: this, body: body as FormData });
    this.upload.dispatchEvent(new ProgressEvent("loadstart"));
  });
  return uploads;
}

function respond(xhr: XMLHttpRequest, status: number, body: unknown = null) {
  vi.spyOn(xhr, "status", "get").mockReturnValue(status);
  vi.spyOn(xhr, "response", "get").mockReturnValue(body);
  xhr.dispatchEvent(new ProgressEvent("load"));
}

describe("registerProfilePhoto", () => {
  it.each([200, 201])(
    "sends the original image and final crop as multipart and accepts %s",
    async (status) => {
      const open = vi.spyOn(XMLHttpRequest.prototype, "open");
      const headers = vi.spyOn(XMLHttpRequest.prototype, "setRequestHeader");
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockRejectedValue(new Error("Unexpected Fetch"));
      const uploads = captureUploads();
      const input = registrationInput();
      const registration = registerProfilePhoto(input);

      expect(open).toHaveBeenCalledWith("PUT", `${apiUrl}${path}`);
      expect(headers).not.toHaveBeenCalled();
      expect(uploads).toHaveLength(1);
      expect(uploads[0].xhr.withCredentials).toBe(true);
      expect(Array.from(uploads[0].body)).toEqual([
        ["image", input.file],
        ["cropX", "0"],
        ["cropY", "17"],
        ["cropSize", "128"],
      ]);
      respond(uploads[0].xhr, status, result);

      await expect(registration).resolves.toEqual(result);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([202, 400, 413, 500])(
    "surfaces an unsuccessful registration status of %s",
    async (status) => {
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockRejectedValue(new Error("Unexpected Fetch"));
      const uploads = captureUploads();
      const registration = registerProfilePhoto(registrationInput());
      respond(uploads[0].xhr, status, result);

      await expect(registration).rejects.toMatchObject({ status });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(uploads).toHaveLength(1);
    },
  );

  it("requires a thumbnail URL on a successful response", async () => {
    const uploads = captureUploads();
    const registration = registerProfilePhoto(registrationInput());
    respond(uploads[0].xhr, 201, {});
    await expect(registration).rejects.toBeInstanceOf(Error);
  });

  it("exposes progress, body completion and auth refresh before a fresh upload attempt", async () => {
    const refresh = createDeferred<Response>();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockReturnValue(refresh.promise);
    const uploads = captureUploads();
    const onUploadEvent = vi.fn();
    const registration = registerProfilePhoto({ ...registrationInput(), onUploadEvent });
    const upload = uploads[0].xhr.upload;

    upload.dispatchEvent(new ProgressEvent("progress", { loaded: 10 }));
    upload.dispatchEvent(
      new ProgressEvent("progress", { loaded: 20, total: 80, lengthComputable: true }),
    );
    upload.dispatchEvent(new ProgressEvent("load"));
    expect(onUploadEvent.mock.calls.map(([event]) => event)).toEqual([
      { type: "start" },
      { type: "progress", loaded: 10, total: 0, lengthComputable: false },
      { type: "progress", loaded: 20, total: 80, lengthComputable: true },
      { type: "complete" },
    ]);

    respond(uploads[0].xhr, 401);
    await vi.waitFor(() => expect(onUploadEvent).toHaveBeenLastCalledWith({ type: "refresh" }));
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`${apiUrl}/auth/refresh`, {
      method: "POST",
      credentials: "include",
    });
    expect(uploads).toHaveLength(1);

    refresh.resolve(new Response(null, { status: 204 }));
    await vi.waitFor(() => expect(uploads).toHaveLength(2));
    expect(onUploadEvent).toHaveBeenLastCalledWith({ type: "start" });
    expect(Array.from(uploads[1].body)).toEqual(Array.from(uploads[0].body));
    respond(uploads[1].xhr, 201, result);
    await expect(registration).resolves.toEqual(result);
  });

  it.each([401, 503])(
    "surfaces refresh failure %s without replaying the upload",
    async (status) => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status }));
      const uploads = captureUploads();
      const registration = registerProfilePhoto(registrationInput());
      respond(uploads[0].xhr, 401);

      await expect(registration).rejects.toMatchObject({ status });
      expect(uploads).toHaveLength(1);
    },
  );

  it("returns the retry's 401 after one successful refresh", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));
    const uploads = captureUploads();
    const registration = registerProfilePhoto(registrationInput());
    respond(uploads[0].xhr, 401);
    await vi.waitFor(() => expect(uploads).toHaveLength(2));
    respond(uploads[1].xhr, 401);

    await expect(registration).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(uploads).toHaveLength(2);
  });

  it("shares one simultaneous refresh with a Fetch request", async () => {
    const refresh = createDeferred<Response>();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockReturnValueOnce(refresh.promise)
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const uploads = captureUploads();
    const onUploadEvent = vi.fn();
    const request = apiFetch("/auth/me");
    const registration = registerProfilePhoto({ ...registrationInput(), onUploadEvent });

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    respond(uploads[0].xhr, 401);
    await vi.waitFor(() => expect(onUploadEvent).toHaveBeenLastCalledWith({ type: "refresh" }));
    refresh.resolve(new Response(null, { status: 204 }));
    await vi.waitFor(() => expect(uploads).toHaveLength(2));
    respond(uploads[1].xhr, 200, result);

    await expect(request).resolves.toMatchObject({ status: 200 });
    await expect(registration).resolves.toEqual(result);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `${apiUrl}/auth/me`,
      `${apiUrl}/auth/refresh`,
      `${apiUrl}/auth/me`,
    ]);
  });

  it("stops waiting for refresh immediately on abort and lets other requests recover", async () => {
    const controller = new AbortController();
    const reason = new DOMException("Deadline reached", "TimeoutError");
    const refresh = createDeferred<Response>();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockReturnValueOnce(refresh.promise)
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const request = apiFetch("/auth/me");
    const uploads = captureUploads();
    const onUploadEvent = vi.fn();
    const registration = registerProfilePhoto({
      ...registrationInput(),
      signal: controller.signal,
      onUploadEvent,
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    respond(uploads[0].xhr, 401);
    await vi.waitFor(() => expect(onUploadEvent).toHaveBeenLastCalledWith({ type: "refresh" }));

    controller.abort(reason);
    await expect(registration).rejects.toBe(reason);
    refresh.resolve(new Response(null, { status: 204 }));
    await expect(request).resolves.toMatchObject({ status: 200 });
    expect(uploads).toHaveLength(1);
  });

  it("shares a 60-second deadline across the initial upload, refresh and retry", async () => {
    vi.useFakeTimers();
    const refresh = createDeferred<Response>();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockReturnValue(refresh.promise);
    const uploads = captureUploads();
    const abort = vi.spyOn(XMLHttpRequest.prototype, "abort").mockImplementation(function (
      this: XMLHttpRequest,
    ) {
      this.dispatchEvent(new ProgressEvent("abort"));
    });
    const registration = registerProfilePhoto(registrationInput());
    const outcome = registration.catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(20_000);
    respond(uploads[0].xhr, 401);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(fetchMock).toHaveBeenCalledOnce();
    refresh.resolve(new Response(null, { status: 204 }));
    await vi.advanceTimersByTimeAsync(14_999);
    expect(uploads).toHaveLength(2);
    expect(abort).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(abort.mock.contexts).toEqual([uploads[1].xhr]);
    await expect(outcome).resolves.toMatchObject({ name: "TimeoutError", refresh: undefined });
    expect(uploads).toHaveLength(2);
  });

  it.each([204, 401])(
    "times out during refresh without replaying after status %s",
    async (status) => {
      vi.useFakeTimers();
      const refresh = createDeferred<Response>();
      const fetchMock = vi.spyOn(globalThis, "fetch").mockReturnValue(refresh.promise);
      const uploads = captureUploads();
      const registration = registerProfilePhoto(registrationInput());
      const outcome = vi.fn();
      void registration.catch(outcome);

      await vi.advanceTimersByTimeAsync(30_000);
      respond(uploads[0].xhr, 401);
      await vi.advanceTimersByTimeAsync(29_999);
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(outcome).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      expect(outcome).toHaveBeenCalledWith(
        expect.objectContaining({ name: "TimeoutError", refresh: expect.any(Promise) }),
      );
      const error = outcome.mock.lastCall?.[0];
      refresh.resolve(new Response(null, { status }));
      await expect(error.refresh).resolves.toMatchObject({ status });
      await vi.advanceTimersByTimeAsync(1);
      expect(uploads).toHaveLength(1);
    },
  );

  it.each(["success", "network failure"] as const)(
    "times out when a late refresh %s arrives before the timeout callback runs",
    async (result) => {
      vi.useFakeTimers();
      const refresh = createDeferred<void>();
      const fetchMock = vi.spyOn(globalThis, "fetch").mockReturnValue(
        refresh.promise.then(() => {
          if (result === "network failure") throw new TypeError("Failed to fetch");
          return new Response(null, { status: 204 });
        }),
      );
      const uploads = captureUploads();
      const registration = registerProfilePhoto(registrationInput());
      const outcome = vi.fn();
      void registration.catch(outcome);

      respond(uploads[0].xhr, 401);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(fetchMock).toHaveBeenCalledOnce();
      vi.spyOn(performance, "now").mockReturnValue(60_001);
      refresh.resolve();
      await vi.advanceTimersByTimeAsync(0);

      expect(outcome).toHaveBeenCalledWith(
        expect.objectContaining({ name: "TimeoutError", refresh: expect.any(Promise) }),
      );
      expect(uploads).toHaveLength(1);
    },
  );

  it("does not upload if already aborted", async () => {
    const uploads = captureUploads();
    await expect(
      registerProfilePhoto({ ...registrationInput(), signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(uploads).toHaveLength(0);
  });

  it("aborts the active upload and preserves the abort reason", async () => {
    const controller = new AbortController();
    const uploads = captureUploads();
    const abort = vi.spyOn(XMLHttpRequest.prototype, "abort").mockImplementation(function (
      this: XMLHttpRequest,
    ) {
      this.dispatchEvent(new ProgressEvent("abort"));
    });
    const registration = registerProfilePhoto({
      ...registrationInput(),
      signal: controller.signal,
    });

    controller.abort();
    await expect(registration).rejects.toBe(controller.signal.reason);
    expect(abort.mock.contexts).toEqual([uploads[0].xhr]);
  });

  it("rejects a network error without refreshing or retrying", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Unexpected Fetch"));
    const uploads = captureUploads();
    const registration = registerProfilePhoto(registrationInput());
    uploads[0].xhr.dispatchEvent(new ProgressEvent("error"));

    await expect(registration).rejects.toBeInstanceOf(TypeError);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(uploads).toHaveLength(1);
  });
});
