BEGIN;

ALTER TABLE "User" RENAME COLUMN "profileImageKey" TO "imageKey";
ALTER TABLE "User" DROP COLUMN "profileImageVersion";

COMMIT;
