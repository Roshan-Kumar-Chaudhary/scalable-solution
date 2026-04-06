ALTER TABLE "Job"
ADD COLUMN "likeCount" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "JobLike" (
    "jobId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobLike_pkey" PRIMARY KEY ("jobId","userId")
);

CREATE INDEX "Job_isPublic_likeCount_sharedAt_idx" ON "Job"("isPublic", "likeCount", "sharedAt");
CREATE INDEX "JobLike_userId_createdAt_idx" ON "JobLike"("userId", "createdAt");
CREATE INDEX "JobLike_jobId_createdAt_idx" ON "JobLike"("jobId", "createdAt");

ALTER TABLE "JobLike"
ADD CONSTRAINT "JobLike_jobId_fkey"
FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "JobLike"
ADD CONSTRAINT "JobLike_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
