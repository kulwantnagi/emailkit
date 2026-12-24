-- Instance sending stop: set when 7-day bounce or complaint rates pass the block level.
-- sendingStopLiftedAt is when an admin lifted it; the next check ignores emails from before it.
ALTER TABLE "EmailSetting" ADD COLUMN "sendingStoppedAt" DATETIME;
ALTER TABLE "EmailSetting" ADD COLUMN "sendingStoppedReason" TEXT;
ALTER TABLE "EmailSetting" ADD COLUMN "sendingStopLiftedAt" DATETIME;
