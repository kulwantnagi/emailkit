-- Company name and postal address shown at the bottom of every email
ALTER TABLE "EmailSetting" ADD COLUMN "companyName" TEXT;
ALTER TABLE "EmailSetting" ADD COLUMN "companyAddress" TEXT;
