import { envSchema } from "@/config/env.schema.js";
import { describe, expect, it } from "vitest";

const validEnv = {
  PORT: "3000",
  APP_DEBUG: "true",
  NODE_ENV: "test",
  JWT_SECRET: "jwt-secret",
  DATABASE_URL: "postgresql://user:password@localhost:5432/app",
  TEST_DATABASE_URL: "postgresql://user:password@localhost:5432/app_test",
  S3_BUCKET: "s3-bucket",
  CLOUDFRONT_DOMAIN: "cloudfront-domain",
  CLOUDFRONT_KEY_PAIR_ID: "cloudfront-key-pair-id",
  CLOUDFRONT_PRIVATE_KEY_PATH: "cloudfront-private-key-path",
};

describe("envSchema", () => {
  it("parses and transforms valid environment variables", () => {
    expect(envSchema.parse(validEnv)).toEqual({
      PORT: 3000,
      APP_DEBUG: true,
      NODE_ENV: "test",
      JWT_SECRET: validEnv.JWT_SECRET,
      DATABASE_URL: validEnv.DATABASE_URL,
      TEST_DATABASE_URL: validEnv.TEST_DATABASE_URL,
      S3_BUCKET: validEnv.S3_BUCKET,
      CLOUDFRONT_DOMAIN: validEnv.CLOUDFRONT_DOMAIN,
      CLOUDFRONT_KEY_PAIR_ID: validEnv.CLOUDFRONT_KEY_PAIR_ID,
      CLOUDFRONT_PRIVATE_KEY_PATH: validEnv.CLOUDFRONT_PRIVATE_KEY_PATH,
    });
  });

  it("rejects input without NODE_ENV", () => {
    const input: Record<string, string> = { ...validEnv };
    delete input.NODE_ENV;

    expect(() => envSchema.parse(input)).toThrow();
  });

  it("rejects an unsupported NODE_ENV", () => {
    expect(() =>
      envSchema.parse({
        ...validEnv,
        NODE_ENV: "staging",
      }),
    ).toThrow();
  });

  it("rejects an unsupported APP_DEBUG value", () => {
    expect(() =>
      envSchema.parse({
        ...validEnv,
        APP_DEBUG: "invalid",
      }),
    ).toThrow();
  });

  it("allows production environment without TEST_DATABASE_URL", () => {
    const input: Record<string, string> = {
      ...validEnv,
      NODE_ENV: "production",
    };
    delete input.TEST_DATABASE_URL;

    expect(envSchema.parse(input)).toMatchObject({
      NODE_ENV: "production",
    });
  });

  it("rejects test environment without TEST_DATABASE_URL", () => {
    const input: Record<string, string> = { ...validEnv };
    delete input.TEST_DATABASE_URL;

    expect(() => envSchema.parse(input)).toThrow();
  });
});
