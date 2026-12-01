-- Amazon SES as an email delivery provider
ALTER TABLE "EmailSetting" ADD COLUMN "sesAccessKeyId" TEXT;
ALTER TABLE "EmailSetting" ADD COLUMN "sesSecretAccessKey" TEXT;
ALTER TABLE "EmailSetting" ADD COLUMN "sesRegion" TEXT;
ALTER TABLE "EmailSetting" ADD COLUMN "sesConfigurationSet" TEXT;
