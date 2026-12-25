-- Opens and clicks made by scanners or link previews are kept apart so they stay out of the stats.
ALTER TABLE "EmailLog" ADD COLUMN "machineOpenAt" DATETIME;
ALTER TABLE "EmailClick" ADD COLUMN "machine" BOOLEAN NOT NULL DEFAULT false;
