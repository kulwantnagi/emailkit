-- No schema change. sendBatchSize 0 now means Automatic (from Amazon SES limits).
-- Turns the untouched default of 40 into Automatic on SES installs.
UPDATE "EmailSetting" SET "sendBatchSize" = 0 WHERE "provider" = 'SES' AND "sendBatchSize" = 40;
