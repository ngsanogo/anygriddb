-- The backups an instance makes by itself (ADR 0197). The service that
-- makes them says here that it is up, what keeps it from working, and what
-- it is doing; an administrator's "back up now" waits here until it takes
-- it. One row: an instance has one such service.
CREATE TABLE "backup_service" (
  "id" boolean PRIMARY KEY DEFAULT true NOT NULL CHECK ("id"),
  "seen_at" timestamp with time zone,
  -- What is left of the disk its folder is on; null when it cannot say.
  "free_bytes" bigint,
  -- Why it could make no backup now: a code, never what a command said.
  "trouble" text CHECK ("trouble" IN ('folder', 'sign_in')),
  -- The files are in an object store no volume of this stack holds.
  "files_elsewhere" boolean DEFAULT false NOT NULL,
  -- What its environment holds, and the settings cannot change: the age
  -- key, and the days a backup is kept.
  "fixed_recipient" text,
  "fixed_keep_days" integer,
  "running_since" timestamp with time zone,
  "asked_at" timestamp with time zone,
  "asked_by" uuid REFERENCES "users" ("id") ON DELETE SET NULL
);--> statement-breakpoint
CREATE INDEX "backup_service_asked_by" ON "backup_service" ("asked_by")
  WHERE "asked_by" IS NOT NULL;--> statement-breakpoint
INSERT INTO "backup_service" DEFAULT VALUES;--> statement-breakpoint
ALTER TABLE "backup_runs"
  ADD COLUMN "origin" text DEFAULT 'script' NOT NULL
    CHECK ("origin" IN ('script', 'schedule', 'person')),
  ADD COLUMN "asked_by" uuid REFERENCES "users" ("id") ON DELETE SET NULL,
  ADD COLUMN "failure" text CHECK (
    "failure" IN ('folder', 'room', 'database', 'files', 'interrupted', 'other')
  );--> statement-breakpoint
CREATE INDEX "backup_runs_asked_by" ON "backup_runs" ("asked_by")
  WHERE "asked_by" IS NOT NULL;
