-- Google Postmaster Tools connection (R2.7): one row, id 'default'. The refresh token is vault-encrypted.
-- confirmedAt null = observe only. lastDataDate is the day (YYYY-MM-DD) of the last figure read.
CREATE TABLE "PostmasterConnection" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "refreshToken" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "connectedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" DATETIME,
    "lastReadAt" DATETIME,
    "lastCheckedAt" DATETIME,
    "lastDataDate" TEXT,
    "lastSpamRate" REAL,
    "lastError" TEXT
);
