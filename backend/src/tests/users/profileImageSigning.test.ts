import { env } from "@/config/env.config.js";
import { createCloudfrontSignedUrl } from "@/lib/cloudfront.js";
import { generateKeyPairSync } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, it, vi } from "vitest";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));

it("signs the requested CloudFront object for 24 hours at whole-second precision", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  vi.mocked(readFile).mockResolvedValue(privateKey.export({ type: "pkcs8", format: "pem" }));
  const issuedAt = Date.UTC(2026, 11, 14, 7, 0, 0, 750);
  const now = vi.spyOn(Date, "now").mockReturnValue(issuedAt);
  const objectKey = "profiles/42/signed-thumbnail/thumbnail.webp";

  try {
    const url = new URL(await createCloudfrontSignedUrl(objectKey));

    expect(url.protocol).toBe("https:");
    expect(url.host).toBe(env.cloudfrontDomain);
    expect(url.pathname).toBe(`/${objectKey}`);
    const expiresAtSeconds = Math.round((issuedAt + 24 * 60 * 60 * 1000) / 1000);
    expect(url.searchParams.get("Expires")).toBe(String(expiresAtSeconds));
    expect(url.searchParams.get("Key-Pair-Id")).toBe(env.cloudfrontKeyPairId);
    expect(url.searchParams.get("Signature")).toBeTruthy();
  } finally {
    now.mockRestore();
  }
});
