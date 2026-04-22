CREATE TABLE "GuestArtTask" (
    "id" TEXT NOT NULL,
    "providerTaskId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "featureUsageId" TEXT NOT NULL,
    "prompt" TEXT,
    "durationMs" INTEGER NOT NULL,
    "resolution" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PROCESSING',
    "providerStatus" TEXT,
    "videoUrl" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),

    CONSTRAINT "GuestArtTask_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GuestArtTask_providerTaskId_key" ON "GuestArtTask"("providerTaskId");
CREATE INDEX "GuestArtTask_deviceId_createdAt_idx" ON "GuestArtTask"("deviceId", "createdAt");
CREATE INDEX "GuestArtTask_featureUsageId_createdAt_idx" ON "GuestArtTask"("featureUsageId", "createdAt");
CREATE INDEX "GuestArtTask_status_createdAt_idx" ON "GuestArtTask"("status", "createdAt");
