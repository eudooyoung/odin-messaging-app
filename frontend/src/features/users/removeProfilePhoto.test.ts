import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDeferred } from "@/tests/createDeferred.ts";
import { removeProfilePhoto } from "./removeProfilePhoto.ts";

describe("removeProfilePhoto", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("recovers the first 401 with one refresh and a DELETE retry", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    await removeProfilePhoto(new AbortController().signal);
    expect(
      fetch.mock.calls.map(([url, init]) => [
        String(url).split("/").slice(-2).join("/"),
        init?.method,
      ]),
    ).toEqual([
      ["me/profile-image", "DELETE"],
      ["auth/refresh", "POST"],
      ["me/profile-image", "DELETE"],
    ]);
  });

  it.each(["initial", "refresh", "retry"])(
    "enforces one 60-second deadline during %s",
    async (stage) => {
      const deferred = createDeferred<Response>();
      const fetch = vi.spyOn(globalThis, "fetch");
      if (stage !== "initial") fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
      if (stage === "retry") fetch.mockReturnValueOnce(deferred.promise);
      fetch.mockImplementationOnce((_url, init) => {
        if (stage === "refresh") return deferred.promise;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), {
            once: true,
          });
        });
      });
      const result = removeProfilePhoto(new AbortController().signal);
      const rejected = expect(result).rejects.toMatchObject({ name: "TimeoutError" });
      if (stage === "retry") {
        await vi.advanceTimersByTimeAsync(40_000);
        deferred.resolve(new Response(null, { status: 204 }));
        await vi.advanceTimersByTimeAsync(0);
        expect(fetch).toHaveBeenCalledTimes(3);
        await vi.advanceTimersByTimeAsync(20_000);
      } else {
        await vi.advanceTimersByTimeAsync(60_000);
      }
      await rejected;
      if (stage === "refresh") {
        deferred.resolve(new Response(null, { status: 204 }));
        await vi.advanceTimersByTimeAsync(0);
      }
      expect(fetch).toHaveBeenCalledTimes(stage === "initial" ? 1 : stage === "refresh" ? 2 : 3);
    },
  );
  it("reports a late refresh 401 following a timed-out DELETE without replaying it", async () => {
    const refresh = createDeferred<Response>();
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockReturnValueOnce(refresh.promise);
    const onLateRefreshUnauthorized = vi.fn();
    const result = removeProfilePhoto(new AbortController().signal, onLateRefreshUnauthorized);
    const rejected = expect(result).rejects.toMatchObject({ name: "TimeoutError" });
    await vi.advanceTimersByTimeAsync(60_000);
    await rejected;
    expect(onLateRefreshUnauthorized).not.toHaveBeenCalled();
    refresh.resolve(new Response(null, { status: 401 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(onLateRefreshUnauthorized).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
