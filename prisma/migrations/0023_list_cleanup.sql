-- Automatic list cleanup (R4.3).
ALTER TABLE "Contact" ADD COLUMN "lastChanceSentAt" DATETIME;
ALTER TABLE "EmailSetting" ADD COLUMN "cleanupEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "EmailSetting" ADD COLUMN "cleanupIssues" INTEGER NOT NULL DEFAULT 6;
ALTER TABLE "EmailSetting" ADD COLUMN "cleanupDays" INTEGER NOT NULL DEFAULT 180;
ALTER TABLE "EmailSetting" ADD COLUMN "cleanupRanOn" TEXT;
ALTER TABLE "EmailSetting" ADD COLUMN "cleanupSentToday" TEXT;
CREATE INDEX "Contact_lastChanceSentAt_idx" ON "Contact"("lastChanceSentAt");
CREATE INDEX "BroadcastRecipient_contactId_createdAt_idx" ON "BroadcastRecipient"("contactId", "createdAt");
