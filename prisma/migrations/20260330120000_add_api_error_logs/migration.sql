CREATE TABLE "ApiErrorLog" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "environment" TEXT,
    "service" TEXT,
    "method" TEXT,
    "path" TEXT,
    "statusCode" INTEGER,
    "message" TEXT NOT NULL,
    "stackTrace" TEXT,
    "requestId" TEXT,
    "serverName" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "requestHeaders" JSONB,
    "requestBody" JSONB,
    "queryParams" JSONB,
    "routeParams" JSONB,
    "meta" JSONB,
    "resolvedAt" TIMESTAMP(3),
    "resolvedNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApiErrorLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ApiErrorLog_createdAt_idx" ON "ApiErrorLog"("createdAt");
CREATE INDEX "ApiErrorLog_source_createdAt_idx" ON "ApiErrorLog"("source", "createdAt");
CREATE INDEX "ApiErrorLog_environment_createdAt_idx" ON "ApiErrorLog"("environment", "createdAt");
CREATE INDEX "ApiErrorLog_statusCode_createdAt_idx" ON "ApiErrorLog"("statusCode", "createdAt");
CREATE INDEX "ApiErrorLog_resolvedAt_createdAt_idx" ON "ApiErrorLog"("resolvedAt", "createdAt");
