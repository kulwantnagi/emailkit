-- Google Postmaster Tools connection (R2.7): one row, id 'default'. The refresh token is vault-encrypted.
-- confirmedAt null = observe only. lastDataDate is the day (YYYY-MM-DD) of the last figure read;
-- lastActedDate the last figure enforced (written only after enforcement succeeded).
CREATE TABLE "PostmasterConnection" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "refreshToken" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "connectedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" DATETIME,
    "lastReadAt" DATETIME,
    "lastCheckedAt" DATETIME,
    "lastDataDate" TEXT,
    "lastActedDate" TEXT,
    "lastSpamRate" REAL,
    "lastError" TEXT
);

-- The Gmail figure (YYYY-MM-DD) a campaign was last paused for by the Postmaster check. Kept after a
-- resume, so a campaign resumed from that pause is not paused again by the same or an older figure.
ALTER TABLE "Broadcast" ADD COLUMN "pausedForPostmasterDate" TEXT;

-- The Gmail figure (YYYY-MM-DD) the Postmaster check last stopped all sending for. Kept after a lift,
-- so a lifted Postmaster stop is not made again by the same or an older figure. Lifting any other stop
-- leaves it alone.
ALTER TABLE "EmailSetting" ADD COLUMN "stoppedForPostmasterDate" TEXT;
