-- A workspace takes its name from a base. A name this version cannot keep
-- stops the upgrade before anything moves: rename that base, then run it
-- again. A database that has no bases yet (a first install) has nothing
-- to check.
DO $$
BEGIN
  IF to_regclass('public.bases') IS NULL THEN
    RETURN;
  END IF;
  IF EXISTS (
    SELECT 1 FROM bases
    WHERE char_length(btrim(name)) < 1 OR char_length(name) > 80
  ) THEN
    RAISE EXCEPTION 'A base has a name this version cannot keep as a workspace name: rename it to between 1 and 80 characters, then upgrade again';
  END IF;
END $$;
