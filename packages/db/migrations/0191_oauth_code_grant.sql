-- The grant an authorization code gave, so that the code used a second time
-- ends it (RFC 6749, section 4.1.2). A code exchanged before this migration
-- names none, and lives ten minutes at most.
ALTER TABLE "oauth_authorization_codes"
  ADD COLUMN "access_id" uuid
  REFERENCES "delegated_accesses" ("id") ON DELETE CASCADE;

CREATE INDEX "oauth_authorization_codes_access"
  ON "oauth_authorization_codes" ("access_id")
  WHERE "access_id" IS NOT NULL;
