import { env } from "@/config/env.config";
import { getSignedUrl } from "@aws-sdk/cloudfront-signer";
import { readFile } from "node:fs/promises";

export const createCloudfrontSignedUrl = async (objectKey: string) => {
  const cloudfrontPrivateKey = await readFile(env.cloudfrontPrivateKeyPath, "utf-8");
  const cloudfrontSignedUrl = getSignedUrl({
    url: `https://${env.cloudfrontDomain}/${objectKey}`,
    keyPairId: env.cloudfrontKeyPairId,
    privateKey: cloudfrontPrivateKey,
    dateLessThan: new Date(Date.now() + 60_000).toISOString(),
  });

  return cloudfrontSignedUrl;
};
