-- Contact profile fields for imports from other platforms (Encharge, Mailchimp, Kit...):
-- where the contact came from, their id there, location, timezone and address quality.

ALTER TABLE "Contact" ADD COLUMN "source" TEXT;
ALTER TABLE "Contact" ADD COLUMN "externalId" TEXT;
ALTER TABLE "Contact" ADD COLUMN "country" TEXT;
ALTER TABLE "Contact" ADD COLUMN "region" TEXT;
ALTER TABLE "Contact" ADD COLUMN "city" TEXT;
ALTER TABLE "Contact" ADD COLUMN "timezone" TEXT;
ALTER TABLE "Contact" ADD COLUMN "emailValidation" TEXT NOT NULL DEFAULT 'UNCHECKED';

CREATE INDEX "Contact_country_idx" ON "Contact"("country");
CREATE INDEX "Contact_source_idx" ON "Contact"("source");
CREATE INDEX "Contact_lastEngagedAt_idx" ON "Contact"("lastEngagedAt");
