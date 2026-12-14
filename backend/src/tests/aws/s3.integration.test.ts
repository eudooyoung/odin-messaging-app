import { env } from "@/config/env.config";
import { createCloudfrontSignedUrl } from "@/lib/cloudfront";
import { deleteObject, putObject } from "@/lib/s3";
import { S3Client } from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

const objectBody = Buffer.from("CloudFront test");

describe("S3", () => {
  it("gets temporary credential", async () => {
    const client = new S3Client({});
    try {
      const credential = await client.config.credentials();

      expect(credential).toMatchObject({
        accessKeyId: expect.any(String),
        secretAccessKey: expect.any(String),
        sessionToken: expect.any(String),
      });
      expect(credential.expiration?.getTime()).toBeGreaterThan(Date.now());
    } finally {
      client.destroy();
    }
  });

  it("gets an object via a CloudFront signed URL", async () => {
    const objectKey = `profiles/test-${randomUUID()}.txt`;
    try {
      await putObject(objectKey, objectBody, "text/plain");
      const cloudfrontSignedUrl = await createCloudfrontSignedUrl(objectKey);
      const response = await fetch(cloudfrontSignedUrl);

      expect(response.status).toBe(200);
      expect(await response.text()).toBe(objectBody.toString("utf8"));
    } finally {
      await deleteObject(objectKey);
    }
  });

  it("rejects access without a CloudFront signed URL", async () => {
    const objectKey = `profiles/test-${randomUUID()}.txt`;
    try {
      await putObject(objectKey, objectBody, "text/plain");
      const response = await fetch(`https://${env.cloudfrontDomain}/${objectKey}`);

      expect(response.status).toBe(403);
    } finally {
      await deleteObject(objectKey);
    }
  });
});
