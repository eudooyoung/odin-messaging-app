import { createCloudfrontSignedUrl } from "@/lib/cloudfront.js";

export const withProfileImageThumbnail = async <T extends { imageKey: string | null }>({
  imageKey,
  ...user
}: T) => ({
  ...user,
  thumbnailUrl:
    imageKey === null ? null : await createCloudfrontSignedUrl(`${imageKey}/thumbnail.webp`),
});
