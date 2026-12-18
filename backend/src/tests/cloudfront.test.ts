import { env } from "@/config/env.config";
import { createCloudfrontSignedUrl } from "@/lib/cloudfront";
import { getSignedUrl } from "@aws-sdk/cloudfront-signer";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@aws-sdk/cloudfront-signer", () => ({ getSignedUrl: vi.fn() }));
vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));

const hour = 3_600_000;
const issuedAt = Date.UTC(2026, 11, 16);
const thumbnailKey = "profiles/1/first/thumbnail.webp";
const detailKey = "profiles/1/first/detail.webp";
const sign = vi.mocked(getSignedUrl);

describe("createCloudfrontSignedUrl", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(issuedAt);
    vi.mocked(readFile).mockReset().mockResolvedValue("private-key");
    sign.mockReset().mockImplementation(({ url }) => `${url}?Signature=${Date.now()}`);
  });

  afterEach(() => vi.useRealTimers());

  it("signs each object variant for 24 hours and reuses URLs with more than one hour remaining", async () => {
    const thumbnail = await createCloudfrontSignedUrl(thumbnailKey);
    await expect(createCloudfrontSignedUrl(detailKey)).resolves.not.toBe(thumbnail);

    vi.setSystemTime(issuedAt + 23 * hour - 1);
    await expect(createCloudfrontSignedUrl(thumbnailKey)).resolves.toBe(thumbnail);

    expect(sign).toHaveBeenCalledTimes(2);
    expect(sign).toHaveBeenCalledWith({
      url: `https://${env.cloudfrontDomain}/${thumbnailKey}`,
      keyPairId: env.cloudfrontKeyPairId,
      privateKey: "private-key",
      dateLessThan: new Date(issuedAt + 24 * hour).toISOString(),
    });
  });

  it("refreshes at one hour remaining and reuses the refreshed URL", async () => {
    const key = "profiles/2/first/detail.webp";
    const original = await createCloudfrontSignedUrl(key);
    vi.setSystemTime(issuedAt + 23 * hour);

    const refreshed = await createCloudfrontSignedUrl(key);
    expect(refreshed).not.toBe(original);
    await expect(createCloudfrontSignedUrl(key)).resolves.toBe(refreshed);
    expect(sign).toHaveBeenCalledTimes(2);
    expect(sign).toHaveBeenLastCalledWith(
      expect.objectContaining({ dateLessThan: new Date(issuedAt + 47 * hour).toISOString() }),
    );
  });

  it.each(["reuse", "refresh"])(
    "evicts the least recently used entry after a %s",
    async (access) => {
      const key = (index: number) => `profiles/3/${access}-${index}/thumbnail.webp`;
      await createCloudfrontSignedUrl(key(0));
      vi.setSystemTime(issuedAt + hour);
      for (let index = 1; index < 10_000; index++) {
        await createCloudfrontSignedUrl(key(index));
      }
      vi.setSystemTime(issuedAt + (access === "reuse" ? 1 : 23) * hour);
      await createCloudfrontSignedUrl(key(0));
      await createCloudfrontSignedUrl(key(10_000));

      sign.mockClear();
      await createCloudfrontSignedUrl(key(0));
      await createCloudfrontSignedUrl(key(2));
      expect(sign).not.toHaveBeenCalled();
      await createCloudfrontSignedUrl(key(1));
      expect(sign).toHaveBeenCalledOnce();
    },
  );

  it("allows retry after signing fails", async () => {
    const key = "profiles/4/first/detail.webp";
    sign.mockImplementationOnce(() => {
      throw new Error("Could not sign");
    });

    await expect(createCloudfrontSignedUrl(key)).rejects.toThrow("Could not sign");
    await expect(createCloudfrontSignedUrl(key)).resolves.toContain(key);
  });
});
