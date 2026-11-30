import { env } from "@/config/env.config";
import type { CreateProfileImageUploadUrlInput } from "@/types/api.types";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const client = new S3Client({});

export const createPresignedPutUrl = async (
  objectKey: string,
  imageData: CreateProfileImageUploadUrlInput,
) => {
  const command = new PutObjectCommand({
    Bucket: env.s3Bucket,
    Key: objectKey,
    ContentType: imageData.contentType,
    ContentLength: imageData.size,
  });

  const signedUrl = await getSignedUrl(client, command, {
    expiresIn: 300,
    signableHeaders: new Set(["content-type", "content-length"]),
  });

  return signedUrl;
};
