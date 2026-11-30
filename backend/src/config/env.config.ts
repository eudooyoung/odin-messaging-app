import { envSchema } from "@/config/env.schema";
import "dotenv/config";

const parsedEnv = envSchema.parse(process.env);

export const env = {
  port: parsedEnv.PORT,
  dbURL: parsedEnv.DATABASE_URL,
  testDbURL: parsedEnv.TEST_DATABASE_URL,
  debug: parsedEnv.APP_DEBUG,
  jwtSecret: parsedEnv.JWT_SECRET,
  nodeEnv: parsedEnv.NODE_ENV,
  frontendOrigin: parsedEnv.FRONTEND_ORIGIN ?? "http://localhost:5173",
  s3Bucket: parsedEnv.S3_BUCKET,
  cloudfrontDomain: parsedEnv.CLOUDFRONT_DOMAIN,
  cloudfrontKeyPairId: parsedEnv.CLOUDFRONT_KEY_PAIR_ID,
  cloudfrontPrivateKeyPath: parsedEnv.CLOUDFRONT_PRIVATE_KEY_PATH,
};
