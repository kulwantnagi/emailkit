-- Campaign auto-pause: Broadcast.status gains PAUSED, with when, why, and when it was resumed
ALTER TABLE "Broadcast" ADD COLUMN "pausedAt" DATETIME;
ALTER TABLE "Broadcast" ADD COLUMN "pausedReason" TEXT;
ALTER TABLE "Broadcast" ADD COLUMN "pauseOverrideAt" DATETIME;

-- The campaign health check looks up the emails of a campaign by BroadcastRecipient.id
CREATE INDEX "EmailLog_origin_originId_idx" ON "EmailLog"("origin", "originId");
