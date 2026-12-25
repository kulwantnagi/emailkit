-- Which mailbox provider each recipient is on, for the "By inbox provider" report.
-- Rules match inboxProviderOf in lib/deliverability/inbox-provider.ts (domain only, no MX lookups).
ALTER TABLE "EmailLog" ADD COLUMN "inboxProvider" TEXT;

UPDATE "EmailLog" SET "inboxProvider" = CASE
  WHEN lower(substr("toEmail", instr("toEmail", '@') + 1)) IN ('gmail.com', 'googlemail.com') THEN 'gmail'
  WHEN lower(substr("toEmail", instr("toEmail", '@') + 1)) = 'msn.com'
    OR lower(substr("toEmail", instr("toEmail", '@') + 1)) LIKE 'outlook.%'
    OR lower(substr("toEmail", instr("toEmail", '@') + 1)) LIKE 'hotmail.%'
    OR lower(substr("toEmail", instr("toEmail", '@') + 1)) LIKE 'live.%' THEN 'outlook'
  WHEN lower(substr("toEmail", instr("toEmail", '@') + 1)) IN ('ymail.com', 'rocketmail.com', 'aol.com')
    OR lower(substr("toEmail", instr("toEmail", '@') + 1)) LIKE 'yahoo.%' THEN 'yahoo'
  WHEN lower(substr("toEmail", instr("toEmail", '@') + 1)) IN ('icloud.com', 'me.com', 'mac.com') THEN 'icloud'
  ELSE 'other'
END;

-- Composite: reports filter origin = 'CAMPAIGN' and group by provider. The per-campaign join uses (origin, originId).
CREATE INDEX "EmailLog_origin_inboxProvider_idx" ON "EmailLog"("origin", "inboxProvider");
