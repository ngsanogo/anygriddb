-- The language an account reads the app in (ADR 0219): what is mailed to
-- it is written in it. None, as every account has until its next visit:
-- the instance's default, as before.
ALTER TABLE "users" ADD COLUMN "locale" text
  CONSTRAINT "users_locale" CHECK ("locale" ~ '^[a-z]{2}$');
