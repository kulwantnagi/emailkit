-- Google Postmaster Tools connection (R2.7): one row, id 'default'. The refresh token is vault-encrypted.
CREATE TABLE "PostmasterConnection" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "refreshToken" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "connectedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastReadAt" DATETIME,
    "lastSpamRate" REAL,
    "lastError" TEXT
);
