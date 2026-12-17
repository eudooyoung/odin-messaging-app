import { env } from "@/config/env.config";
import { getSignedUrl } from "@aws-sdk/cloudfront-signer";
import { readFile } from "node:fs/promises";

const hourMs = 60 * 60 * 1000;
const urlLifetimeMs = 24 * hourMs;
const maxCacheEntries = 10_000;
const signedUrls = new Map<string, { url: string; expiresAt: number }>();

export const deleteCloudfrontSignedUrl = (objectKey: string) => {
  signedUrls.delete(objectKey);
};

const reuseSignedUrl = (objectKey: string) => {
  const cached = signedUrls.get(objectKey);
  if (!cached || cached.expiresAt - Date.now() <= hourMs) return;

  signedUrls.delete(objectKey);
  signedUrls.set(objectKey, cached);
  return cached.url;
};

export const createCloudfrontSignedUrl = async (objectKey: string) => {
  const cachedUrl = reuseSignedUrl(objectKey);
  if (cachedUrl !== undefined) return cachedUrl;

  const cloudfrontPrivateKey = await readFile(env.cloudfrontPrivateKeyPath, "utf-8");
  const concurrentlySignedUrl = reuseSignedUrl(objectKey);
  if (concurrentlySignedUrl !== undefined) return concurrentlySignedUrl;

  // CloudFront signed URLs express expiration in whole seconds.
  const expiresAt = Math.round((Date.now() + urlLifetimeMs) / 1000) * 1000;
  const url = getSignedUrl({
    url: `https://${env.cloudfrontDomain}/${objectKey}`,
    keyPairId: env.cloudfrontKeyPairId,
    privateKey: cloudfrontPrivateKey,
    dateLessThan: new Date(expiresAt).toISOString(),
  });

  signedUrls.delete(objectKey);
  signedUrls.set(objectKey, { url, expiresAt });
  if (signedUrls.size > maxCacheEntries) {
    const oldest = signedUrls.keys().next();
    if (!oldest.done) signedUrls.delete(oldest.value);
  }

  return url;
};
