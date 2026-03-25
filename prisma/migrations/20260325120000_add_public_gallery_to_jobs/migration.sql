ALTER TABLE "Job"
ADD COLUMN "isPublic" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "sharedCaption" TEXT,
ADD COLUMN "sharedAt" TIMESTAMP(3),
ADD COLUMN "viewCount" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "Job_isPublic_sharedAt_idx" ON "Job"("isPublic", "sharedAt");
CREATE INDEX "Job_isPublic_viewCount_sharedAt_idx" ON "Job"("isPublic", "viewCount", "sharedAt");
