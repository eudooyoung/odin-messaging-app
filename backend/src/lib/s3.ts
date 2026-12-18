import { env } from "@/config/env.config";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const client = new S3Client({});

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
