import { env } from "@/config/env.config.js";
import { createCloudfrontSignedUrl } from "@/lib/cloudfront.js";
import { generateKeyPairSync } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, it, vi } from "vitest";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));

it("signs the requested CloudFront object until 60 seconds after issuance", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  vi.mocked(readFile).mockResolvedValue(privateKey.export({ type: "pkcs8", format: "pem" }));
  const issuedAt = Date.UTC(2026, 11, 14, 7);
  const now = vi.spyOn(Date, "now").mockReturnValue(issuedAt);
  const objectKey = "profiles/42/signed-thumbnail/thumbnail.webp";

  try {
    const url = new URL(await createCloudfrontSignedUrl(objectKey));

    expect(url.protocol).toBe("https:");
    expect(url.host).toBe(env.cloudfrontDomain);
    expect(url.pathname).toBe(`/${objectKey}`);
    expect(url.searchParams.get("Expires")).toBe(String((issuedAt + 60_000) / 1000));
    expect(url.searchParams.get("Key-Pair-Id")).toBe(env.cloudfrontKeyPairId);
    expect(url.searchParams.get("Signature")).toBeTruthy();
  } finally {
    now.mockRestore();
  }
});
