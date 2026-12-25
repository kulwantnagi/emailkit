-- Which mailbox provider each recipient is on, for the "By inbox provider" report.
-- Rules match inboxProviderOf in lib/deliverability/inbox-provider.ts (domain only, no MX lookups):
-- the domain is the text after the LAST '@', trimmed and lower-cased; no '@' means 'other'.
-- Known difference: SQLite lower() folds ASCII only (JS also folds non-ASCII), and trim() here
-- strips space, tab, CR, LF, VT and FF (JS trims every Unicode space). Neither matters for the
-- supported provider domains, which are plain ASCII.
ALTER TABLE "EmailLog" ADD COLUMN "inboxProvider" TEXT;

-- Step 1: park the domain in the new column. replace(x, rtrim(x, replace(x, '@', '')), '') cuts everything up to and including the last '@'.
UPDATE "EmailLog" SET "inboxProvider" = CASE
  WHEN instr("toEmail", '@') = 0 THEN ''
  ELSE lower(trim(replace("toEmail", rtrim("toEmail", replace("toEmail", '@', '')), ''), ' ' || char(9) || char(10) || char(11) || char(12) || char(13)))
END;

-- Step 2: turn the domain into a provider. Each LIKE family needs something after its prefix.
UPDATE "EmailLog" SET "inboxProvider" = CASE
  WHEN "inboxProvider" IN ('gmail.com', 'googlemail.com') THEN 'gmail'
  WHEN "inboxProvider" = 'msn.com'
    OR ("inboxProvider" LIKE 'outlook.%' AND length("inboxProvider") > 8)
    OR ("inboxProvider" LIKE 'hotmail.%' AND length("inboxProvider") > 8)
    OR ("inboxProvider" LIKE 'live.%' AND length("inboxProvider") > 5) THEN 'outlook'
  WHEN "inboxProvider" IN ('ymail.com', 'rocketmail.com', 'aol.com')
    OR ("inboxProvider" LIKE 'yahoo.%' AND length("inboxProvider") > 6) THEN 'yahoo'
  WHEN "inboxProvider" IN ('icloud.com', 'me.com', 'mac.com') THEN 'icloud'
  ELSE 'other'
END;
