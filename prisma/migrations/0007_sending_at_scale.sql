-- Queued and scheduled campaigns, bounce handling, per-link clicks,
-- suppression list, double opt-in and rate limiting

ALTER TABLE "Broadcast" ADD COLUMN "scheduledAt" DATETIME;
ALTER TABLE "Broadcast" ADD COLUMN "lockedUntil" DATETIME;
ALTER TABLE "Broadcast" ADD COLUMN "failedCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Broadcast" ADD COLUMN "bouncedCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Broadcast" ADD COLUMN "complaintCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Broadcast" ADD COLUMN "unsubscribedCount" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "BroadcastRecipient_broadcastId_contactId_idx" ON "BroadcastRecipient"("broadcastId", "contactId");

ALTER TABLE "EmailLog" ADD COLUMN "bouncedAt" DATETIME;
ALTER TABLE "EmailLog" ADD COLUMN "unsubscribedAt" DATETIME;
CREATE INDEX "EmailLog_messageId_idx" ON "EmailLog"("messageId");

ALTER TABLE "EmailSetting" ADD COLUMN "sendBatchSize" INTEGER NOT NULL DEFAULT 40;

ALTER TABLE "Contact" ADD COLUMN "pendingFormId" TEXT;
ALTER TABLE "Form" ADD COLUMN "doubleOptIn" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "EmailClick" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "emailLogId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "broadcastId" TEXT,
    "sequenceEmailId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "EmailClick_broadcastId_idx" ON "EmailClick"("broadcastId");
CREATE INDEX "EmailClick_sequenceEmailId_idx" ON "EmailClick"("sequenceEmailId");
CREATE INDEX "EmailClick_emailLogId_idx" ON "EmailClick"("emailLogId");

CREATE TABLE "Suppression" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "Suppression_email_key" ON "Suppression"("email");
CREATE INDEX "Suppression_reason_idx" ON "Suppression"("reason");

CREATE TABLE "RateLimit" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "windowStart" DATETIME NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0
);
