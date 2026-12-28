// Run with tsx after applying the imageKey migrations, while legacy edits are paused.
// Explicit environment overrides are required before loading the application's .env.
import { createHash } from "node:crypto";

const { MIGRATION_DATABASE_URL, MIGRATION_S3_BUCKET } = process.env;
if (!MIGRATION_DATABASE_URL || !MIGRATION_S3_BUCKET) {
  throw new Error("Set MIGRATION_DATABASE_URL and MIGRATION_S3_BUCKET explicitly");
}
process.env.DATABASE_URL = MIGRATION_DATABASE_URL;
process.env.S3_BUCKET = MIGRATION_S3_BUCKET;

const { prisma } = await import("@/lib/prisma.js");
const { processCenteredProfileImage, uploadProfileImageVariants } =
  await import("@/services/user.service.js");

// Pin the reviewed snapshot. A retry after a crash must target the same four objects.
const invalidUrl = "684b0e587cba71b4651e9eb4dfd6afded59cb46c9a3271386c7b414b89e93383";
const inlineJpeg = "47de38171d9d263c3b84131cc02732916aaecc86d9e620476c9da0fcfd1f08f0";
const remoteUrl = "b40364087393faea8c96d4174fa8b6a18bad24679786691e21bcc662b46f0b23";
const remoteJpeg = "7334ec0418358b90417bd86b59206525fda0eb35c1317b25ce488b475c4750e9";
const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

const download = async (source: string) => {
  const url = new URL(source);
  if (url.origin !== "https://i.pinimg.com") throw new Error("Unexpected image origin");
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.body) throw new Error(`Image download failed: ${response.status}`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 5 * 1024 ** 2) throw new Error("Image exceeds 5 MiB");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (digest(bytes) !== remoteJpeg) throw new Error("Remote image changed");
  return bytes;
};

const migrate = async (apply: boolean) => {
  const users = await prisma.user.findMany({
    where: { profileImage: { not: null } },
    select: { id: true, profileImage: true, imageKey: true },
    orderBy: { id: "asc" },
  });

  const invalid = users.find((user) => user.id === 9);
  if (
    invalid &&
    (invalid.imageKey !== null ||
      !invalid.profileImage ||
      digest(invalid.profileImage) !== invalidUrl)
  ) {
    throw new Error("Unexpected legacy URL or existing image for user 9");
  }
  if (users.length !== (invalid ? 3 : 2)) throw new Error("Unexpected legacy image count");

  const pending: {
    id: number;
    source: string;
    prefix: string;
    variants: Awaited<ReturnType<typeof processCenteredProfileImage>>;
  }[] = [];
  for (const [id, fingerprint, uuid] of [
    [15, inlineJpeg, "ca89f978-15b7-4d6a-8d62-3793ec91c6f7"],
    [16, remoteUrl, "31f60888-8929-4a27-b967-30a31aca41a6"],
  ] as const) {
    const user = users.find((row) => row.id === id);
    const source = user?.profileImage;
    if (!source || digest(source) !== fingerprint) throw new Error(`Source changed for user ${id}`);
    const prefix = `profiles/${id}/${uuid}`;
    if (user.imageKey === prefix) continue;
    if (user.imageKey !== null) throw new Error(`Another image exists for user ${id}`);
    const bytes =
      fingerprint === inlineJpeg
        ? Buffer.from(source.slice("data:image/jpeg;base64,".length), "base64")
        : await download(source);
    pending.push({ id, source, prefix, variants: await processCenteredProfileImage(bytes) });
  }

  console.log({ apply, uploadPairs: pending.length, clearInvalid: Boolean(invalid) });
  if (!apply || (!pending.length && !invalid)) return;

  // Serialize competing runs before PUT. Rollback leaves retryable objects at fixed keys.
  // Never delete on a lost commit response: the DB may already reference both pairs.
  await prisma.$transaction(
    async (tx) => {
      for (const { id, source, prefix, variants } of pending) {
        const changed = await tx.$executeRaw`
        UPDATE "User" SET "imageKey" = ${prefix}
        WHERE id = ${id} AND "imageKey" IS NULL AND "profileImage" = ${source}`;
        if (changed !== 1) throw new Error(`Source changed for user ${id}, rerun migration`);
        await uploadProfileImageVariants(prefix, variants);
      }
      if (invalid) {
        const changed = await tx.$executeRaw`
        UPDATE "User" SET "profileImage" = NULL
        WHERE id = ${invalid.id} AND "imageKey" IS NULL AND "profileImage" = ${invalid.profileImage}`;
        if (changed !== 1) throw new Error("Invalid URL changed, rerun migration");
      }
    },
    { timeout: 60000 },
  );
};

try {
  await migrate(process.argv.includes("--apply"));
} finally {
  await prisma.$disconnect();
}
