-- One row per recipient domain (address check, R4.1). hasMx null = not known yet.
CREATE TABLE "DomainCheck" (
    "domain" TEXT NOT NULL PRIMARY KEY,
    "hasMx" BOOLEAN,
    "checkedAt" DATETIME NOT NULL,
    "failedAt" DATETIME,
    "registeredAt" DATETIME,
    "registryCheckedAt" DATETIME
);
