/*
  Warnings:

  - The values [MOTION] on the enum `FileKind` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `motionFileId` on the `Job` table. All the data in the column will be lost.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "FileKind_new" AS ENUM ('DRAWING', 'OUTPUT', 'THUMBNAIL');
ALTER TABLE "FileObject" ALTER COLUMN "kind" TYPE "FileKind_new" USING ("kind"::text::"FileKind_new");
ALTER TYPE "FileKind" RENAME TO "FileKind_old";
ALTER TYPE "FileKind_new" RENAME TO "FileKind";
DROP TYPE "FileKind_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "Job" DROP CONSTRAINT "Job_motionFileId_fkey";

-- AlterTable
ALTER TABLE "Job" DROP COLUMN "motionFileId",
ADD COLUMN     "motionPreset" TEXT NOT NULL DEFAULT 'default_5s';
