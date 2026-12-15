-- A notice kept for a digest names its row as the bell's does: as text, for
-- a client's row is named by its key (ADR 0006). As a uuid it refused every
-- such notice, and with it the others delivered at the same time.
ALTER TABLE "notification_digest_items"
  ALTER COLUMN "row_id" TYPE text USING "row_id"::text;
