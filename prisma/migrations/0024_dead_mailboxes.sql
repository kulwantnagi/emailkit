-- Dead mailboxes and dead domains (R4.4).
ALTER TABLE "Contact" ADD COLUMN "bouncesClearedAt" DATETIME;
ALTER TABLE "EmailLog" ADD COLUMN "softBouncedAt" DATETIME;
ALTER TABLE "EmailSetting" ADD COLUMN "fullMailboxSweptOn" TEXT;
ALTER TABLE "EmailSetting" ADD COLUMN "domainsRecheckedOn" TEXT;
