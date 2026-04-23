ALTER TABLE "User"
ADD COLUMN "pushNotificationsEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "productUpdatesEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE TYPE "NotificationPlatform" AS ENUM ('ANDROID', 'IOS', 'WEB', 'UNKNOWN');

CREATE TABLE "NotificationDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fcmToken" TEXT NOT NULL,
    "platform" "NotificationPlatform" NOT NULL DEFAULT 'UNKNOWN',
    "appVersion" TEXT,
    "deviceModel" TEXT,
    "pushEnabled" BOOLEAN NOT NULL DEFAULT false,
    "productUpdatesEnabled" BOOLEAN NOT NULL DEFAULT false,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "invalidatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationDevice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NotificationCampaign" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "imageUrl" TEXT,
    "deepLink" TEXT,
    "data" JSONB,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "invalidTokenCount" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationCampaign_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "NotificationDevice_fcmToken_key" ON "NotificationDevice"("fcmToken");
CREATE INDEX "NotificationDevice_userId_createdAt_idx" ON "NotificationDevice"("userId", "createdAt");
CREATE INDEX "NotificationDevice_userId_invalidatedAt_idx" ON "NotificationDevice"("userId", "invalidatedAt");
CREATE INDEX "NotificationDevice_pushEnabled_productUpdatesEnabled_invalidatedAt_idx" ON "NotificationDevice"("pushEnabled", "productUpdatesEnabled", "invalidatedAt");

CREATE INDEX "NotificationCampaign_type_createdAt_idx" ON "NotificationCampaign"("type", "createdAt");
CREATE INDEX "NotificationCampaign_status_createdAt_idx" ON "NotificationCampaign"("status", "createdAt");
CREATE INDEX "NotificationCampaign_createdByUserId_createdAt_idx" ON "NotificationCampaign"("createdByUserId", "createdAt");

ALTER TABLE "NotificationDevice"
ADD CONSTRAINT "NotificationDevice_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "NotificationCampaign"
ADD CONSTRAINT "NotificationCampaign_createdByUserId_fkey"
FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
