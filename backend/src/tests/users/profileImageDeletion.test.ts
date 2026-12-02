import { env } from "@/config/env.config";
import { deleteObject } from "@/lib/s3";
import type { S3ClientConfig } from "@aws-sdk/client-s3";
import { Readable } from "node:stream";
import { expect, it, vi } from "vitest";

const { handle } = vi.hoisted(() => ({ handle: vi.fn() }));

vi.mock("@aws-sdk/client-s3", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@aws-sdk/client-s3")>();
  return {
    ...actual,
    S3Client: class extends actual.S3Client {
      constructor(config: S3ClientConfig) {
        super({
          ...config,
          region: "ap-northeast-2",
          credentials: { accessKeyId: "test-access-key", secretAccessKey: "test-secret-key" },
          forcePathStyle: true,
          retryMode: "standard",
          maxAttempts: 2,
          requestHandler: { handle },
        });
      }
    },
  };
});

it("retries a transient S3 object deletion failure through the SDK transport", async () => {
  const key = "profiles/1/a90e4338-f3c1-440a-aed8-41d17505cece/thumbnail.webp";
  handle
    .mockResolvedValueOnce({
      response: {
        statusCode: 503,
        headers: {},
        body: Readable.from(["<Error><Code>ServiceUnavailable</Code></Error>"]),
      },
    })
    .mockResolvedValueOnce({ response: { statusCode: 204, headers: {} } });

  await deleteObject(key);

  const request = expect.objectContaining({ method: "DELETE", path: `/${env.s3Bucket}/${key}` });
  expect(handle).toHaveBeenCalledTimes(2);
  expect(handle).toHaveBeenNthCalledWith(1, request, expect.anything());
  expect(handle).toHaveBeenNthCalledWith(2, request, expect.anything());
});
