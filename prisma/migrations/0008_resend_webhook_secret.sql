-- Signing secret of the Resend webhook endpoint, used to verify its calls
ALTER TABLE "EmailSetting" ADD COLUMN "resendWebhookSecret" TEXT;
