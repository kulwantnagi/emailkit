-- Allow referencing pre-created EmailTemplate in Double Opt-in
ALTER TABLE "Form" ADD COLUMN "optInTemplateId" TEXT;
ALTER TABLE "EmailSetting" ADD COLUMN "optInTemplateId" TEXT;
