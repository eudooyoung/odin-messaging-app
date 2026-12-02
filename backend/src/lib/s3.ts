import { env } from "@/config/env.config";
import type { CreateProfileImageUploadUrlInput } from "@/types/api.types";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Readable } from "node:stream";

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

export const getObject = async (objectKey: string) => {
  const command = new GetObjectCommand({
    Bucket: env.s3Bucket,
    Key: objectKey,
  });

  try {
    const { Body } = await client.send(command);
    if (Body && !(Body instanceof Readable)) {
      throw new Error("Expected a Node.js readable S3 object body");
    }

    return Body;
  } catch (error) {
    if (error instanceof NoSuchKey) {
      return undefined;
    }

    throw error;
  }
};

export const putObject = async (objectKey: string, body: Buffer, contentType: string) => {
  await client.send(
    new PutObjectCommand({
      Bucket: env.s3Bucket,
      Key: objectKey,
      Body: body,
      ContentType: contentType,
    }),
  );
};

export const deleteObject = async (objectKey: string) => {
  await client.send(new DeleteObjectCommand({ Bucket: env.s3Bucket, Key: objectKey }));
};
