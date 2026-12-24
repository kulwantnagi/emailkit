-- Campaign auto-pause: Broadcast.status gains PAUSED, with when, why, and when it was resumed
ALTER TABLE "Broadcast" ADD COLUMN "pausedAt" DATETIME;
ALTER TABLE "Broadcast" ADD COLUMN "pausedReason" TEXT;
ALTER TABLE "Broadcast" ADD COLUMN "pauseOverrideAt" DATETIME;
