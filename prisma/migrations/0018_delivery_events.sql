-- What the provider reports about each email beyond bounces: delivered, delayed, refused.
ALTER TABLE "EmailLog" ADD COLUMN "deliveredAt" DATETIME;
ALTER TABLE "EmailLog" ADD COLUMN "deferredCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "EmailLog" ADD COLUMN "lastDeferralAt" DATETIME;
ALTER TABLE "EmailLog" ADD COLUMN "lastDeferral" TEXT;
ALTER TABLE "EmailLog" ADD COLUMN "refusedAt" DATETIME;
ALTER TABLE "EmailLog" ADD COLUMN "bounceKind" TEXT;
CREATE INDEX "EmailLog_bounceKind_bouncedAt_idx" ON "EmailLog"("bounceKind", "bouncedAt");
