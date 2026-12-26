-- Form bot protection and signup health (R4.2).
ALTER TABLE "EmailSetting" ADD COLUMN "turnstileSiteKey" TEXT;
ALTER TABLE "EmailSetting" ADD COLUMN "turnstileSecret" TEXT;
ALTER TABLE "Form" ADD COLUMN "emailsHeldAt" DATETIME;
ALTER TABLE "Form" ADD COLUMN "emailsHeldReason" TEXT;
ALTER TABLE "Form" ADD COLUMN "emailsReleasedAt" DATETIME;
ALTER TABLE "Contact" ADD COLUMN "formSignupAt" DATETIME;
ALTER TABLE "Contact" ADD COLUMN "optInHeldAt" DATETIME;
CREATE INDEX "Contact_optInHeldAt_idx" ON "Contact"("optInHeldAt");
