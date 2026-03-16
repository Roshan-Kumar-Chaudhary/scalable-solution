-- CreateTable
CREATE TABLE "Devices" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "macId" TEXT NOT NULL,
    "ipAddress" TEXT NOT NULL,

    CONSTRAINT "Devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeatureUsage" (
    "id" TEXT NOT NULL,
    "device_id" TEXT NOT NULL,
    "art" INTEGER NOT NULL,
    "limit" INTEGER NOT NULL,

    CONSTRAINT "FeatureUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FeatureUsage_device_id_idx" ON "FeatureUsage"("device_id");

-- AddForeignKey
ALTER TABLE "FeatureUsage" ADD CONSTRAINT "FeatureUsage_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "Devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
