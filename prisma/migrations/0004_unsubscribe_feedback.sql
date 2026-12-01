-- Answers collected on the public unsubscribe page
CREATE TABLE "UnsubscribeFeedback" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "contactId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "preferredFrequency" TEXT,
    "comment" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UnsubscribeFeedback_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "UnsubscribeFeedback_contactId_key" ON "UnsubscribeFeedback"("contactId");
CREATE INDEX "UnsubscribeFeedback_reason_idx" ON "UnsubscribeFeedback"("reason");
CREATE INDEX "UnsubscribeFeedback_createdAt_idx" ON "UnsubscribeFeedback"("createdAt");
