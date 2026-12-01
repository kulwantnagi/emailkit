-- First click on a tracked link in an email
ALTER TABLE "EmailLog" ADD COLUMN "clickedAt" DATETIME;
