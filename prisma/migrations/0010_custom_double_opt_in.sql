-- Custom Double Opt-in confirmation email settings for Form and EmailSetting
ALTER TABLE "Form" ADD COLUMN "optInSubject" TEXT;
ALTER TABLE "Form" ADD COLUMN "optInHeading" TEXT;
ALTER TABLE "Form" ADD COLUMN "optInMessage" TEXT;
ALTER TABLE "Form" ADD COLUMN "optInButtonText" TEXT;

ALTER TABLE "EmailSetting" ADD COLUMN "optInSubject" TEXT;
ALTER TABLE "EmailSetting" ADD COLUMN "optInHeading" TEXT;
ALTER TABLE "EmailSetting" ADD COLUMN "optInMessage" TEXT;
ALTER TABLE "EmailSetting" ADD COLUMN "optInButtonText" TEXT;
