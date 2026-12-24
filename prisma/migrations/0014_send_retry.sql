-- Retry sends the provider throttled: BroadcastRecipient.status gains RETRY, with how many
-- attempts were made and when the next one is due
ALTER TABLE "BroadcastRecipient" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "BroadcastRecipient" ADD COLUMN "nextAttemptAt" DATETIME;
