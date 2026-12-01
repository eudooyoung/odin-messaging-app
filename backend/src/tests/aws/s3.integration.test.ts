import { env } from "@/config/env.config";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl as getCloudfrontSignedUrl } from "@aws-sdk/cloudfront-signer";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("S3", () => {
  let client: S3Client;

  beforeEach(() => {
    client = new S3Client({});
  });

  afterEach(() => {
    client.destroy();
  });

  it("gets temporary credential", async () => {
    const credential = await client.config.credentials();

    expect(credential).toMatchObject({
      accessKeyId: expect.any(String),
      secretAccessKey: expect.any(String),
      sessionToken: expect.any(String),
    });
    expect(credential.expiration?.getTime()).toBeGreaterThan(Date.now());
  });

  it("uploads an object via a presigned URL", async () => {
    const objectKey = `uploads/test=${randomUUID()}.txt`;
    try {
      const signedUrl = await getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket: env.s3Bucket,
          Key: objectKey,
        }),
        { expiresIn: 60 },
      );

      const response = await fetch(signedUrl, { method: "PUT", body: "presigned test" });

      expect(response.status).toBe(200);
    } finally {
      await client.send(
        new DeleteObjectCommand({
          Bucket: env.s3Bucket,
          Key: objectKey,
        }),
      );
    }
  });

  it("gets an object via a CloudFront signed URL", async () => {
    const objectKey = `profiles/test=${randomUUID()}.txt`;
    try {
      // presigned url
      const signedUrl = await getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket: env.s3Bucket,
          Key: objectKey,
        }),
        { expiresIn: 60 },
      );
      const putResponse = await fetch(signedUrl, { method: "PUT", body: "presigned test" });
      expect(putResponse.status).toBe(200);

      // cloudfront signed url
      const cloudfrontPrivateKey = await readFile(env.cloudfrontPrivateKeyPath, "utf-8");
      const cloudfrontSignedUrl = getCloudfrontSignedUrl({
        url: `https://${env.cloudfrontDomain}/${objectKey}`,
        keyPairId: env.cloudfrontKeyPairId,
        privateKey: cloudfrontPrivateKey,
        dateLessThan: new Date(Date.now() + 60_000).toISOString(),
      });

      // act
      const response = await fetch(cloudfrontSignedUrl);

      // assert
      expect(response.status).toBe(200);
      expect(await response.text()).toBe("presigned test");
    } finally {
      await client.send(new DeleteObjectCommand({ Bucket: env.s3Bucket, Key: objectKey }));
    }
  });

  it("rejects access without a CloudFront signed URL", async () => {
    const objectKey = `profiles/test=${randomUUID()}.txt`;
    try {
      // put object
      const signedUrl = await getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket: env.s3Bucket,
          Key: objectKey,
        }),
        { expiresIn: 60 },
      );
      const putResponse = await fetch(signedUrl, { method: "PUT", body: "presigned test" });
      expect(putResponse.status).toBe(200);

      // get object
      const cloudfrontUrlWithoutSign = `https://${env.cloudfrontDomain}/${objectKey}`;

      // act
      const response = await fetch(cloudfrontUrlWithoutSign);

      // assert
      expect(response.status).toBe(403);
    } finally {
      await client.send(new DeleteObjectCommand({ Bucket: env.s3Bucket, Key: objectKey }));
    }
  });

  it("rejects access to the original image via CloudFront signed URL", async () => {
    const objectKey = `uploads/test=${randomUUID()}.txt`;
    try {
      // arrange
      const signedUrl = await getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket: env.s3Bucket,
          Key: objectKey,
        }),
        { expiresIn: 60 },
      );
      const putResponse = await fetch(signedUrl, { method: "PUT", body: "presigned test" });
      expect(putResponse.status).toBe(200);

      const cloudfrontPrivateKey = await readFile(env.cloudfrontPrivateKeyPath, "utf-8");
      const cloudfrontSignedUrl = getCloudfrontSignedUrl({
        url: `https://${env.cloudfrontDomain}/${objectKey}`,
        keyPairId: env.cloudfrontKeyPairId,
        privateKey: cloudfrontPrivateKey,
        dateLessThan: new Date(Date.now() + 60_000).toISOString(),
      });

      // act
      const response = await fetch(cloudfrontSignedUrl);

      // assert
      expect(response.status).toBe(403);
    } finally {
      await client.send(new DeleteObjectCommand({ Bucket: env.s3Bucket, Key: objectKey }));
    }
  });
});
