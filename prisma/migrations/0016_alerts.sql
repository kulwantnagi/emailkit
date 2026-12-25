-- Admin alerts from the deliverability checks (campaign paused, sending stopped, ...). One row per key.
CREATE TABLE "DeliverabilityAlert" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" DATETIME,
    "emailedAt" DATETIME
);

CREATE UNIQUE INDEX "DeliverabilityAlert_key_key" ON "DeliverabilityAlert"("key");
CREATE INDEX "DeliverabilityAlert_resolvedAt_idx" ON "DeliverabilityAlert"("resolvedAt");
