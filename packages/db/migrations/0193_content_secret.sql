-- A row of a client's view without a key is named by a digest of its
-- content, now keyed by a secret of its source's, made here at random for
-- each one and never shown: a row's id says nothing of a value its reader
-- may not see.
ALTER TABLE "sources"
  ADD COLUMN "content_secret" text NOT NULL
  DEFAULT replace(gen_random_uuid()::text, '-', '')
  CHECK ("content_secret" ~ '^[0-9a-f]{32}$');

-- The change trail keeps a source's settings, never that secret.
CREATE OR REPLACE FUNCTION audit_catalog()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  actor uuid;
  reason text;
  origin text;
  subject uuid;
  payload jsonb;
  old_payload jsonb;
  new_payload jsonb;
  target text;
BEGIN
  IF current_setting('anygrid.migrate', true) = 'on'
    AND ag_role_owns_store(session_user) THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  BEGIN
    actor := nullif(current_setting('anygrid.user_id', true), '')::uuid;
  EXCEPTION
    WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'Audit context required';
  END;
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Audit context required';
  END IF;

  reason := nullif(current_setting('anygrid.reason', true), '');
  origin := left(nullif(current_setting('anygrid.source', true), ''), 80);

  IF TG_OP = 'DELETE' THEN
    payload := to_jsonb(OLD);
    old_payload := payload;
    new_payload := NULL;
  ELSIF TG_OP = 'UPDATE' THEN
    payload := to_jsonb(NEW);
    old_payload := to_jsonb(OLD);
    new_payload := payload;
  ELSE
    payload := to_jsonb(NEW);
    old_payload := NULL;
    new_payload := payload;
  END IF;

  -- A source's passwords, even encrypted, never enter the audit trail,
  -- nor the secret the ids of its rows without a key are keyed with.
  IF TG_TABLE_NAME = 'sources' THEN
    old_payload := old_payload - 'password_ciphertext' - 'password_nonce'
      - 'replica_password_ciphertext' - 'replica_password_nonce'
      - 'content_secret';
    new_payload := new_payload - 'password_ciphertext' - 'password_nonce'
      - 'replica_password_ciphertext' - 'replica_password_nonce'
      - 'content_secret';
  END IF;
  -- Nor a delegated access's secret (ADR 0131), nor a link's password,
  -- even hashed.
  IF TG_TABLE_NAME = 'delegated_accesses' THEN
    old_payload := old_payload - 'secret_hash' - 'password_hash';
    new_payload := new_payload - 'secret_hash' - 'password_hash';
  END IF;
  -- Invitations: never the link token, nor the address invited. The
  -- trail names people by their account, and is kept when one is erased;
  -- an invitation taken becomes a role, which names its account.
  IF TG_TABLE_NAME = 'invitations' THEN
    old_payload := old_payload - 'token_hash' - 'email';
    new_payload := new_payload - 'token_hash' - 'email';
  END IF;
  -- Webhooks: never sealed secrets or headers; target without its query.
  IF TG_TABLE_NAME = 'webhooks' THEN
    old_payload := old_payload - 'secret_ciphertext' - 'secret_nonce'
      - 'headers_ciphertext' - 'headers_nonce';
    new_payload := new_payload - 'secret_ciphertext' - 'secret_nonce'
      - 'headers_ciphertext' - 'headers_nonce';
    IF old_payload ? 'target' THEN
      target := split_part(old_payload ->> 'target', '?', 1);
      old_payload := jsonb_set(old_payload, '{target}', to_jsonb(target));
    END IF;
    IF new_payload ? 'target' THEN
      target := split_part(new_payload ->> 'target', '?', 1);
      new_payload := jsonb_set(new_payload, '{target}', to_jsonb(target));
    END IF;
  END IF;
  -- Automations: never the sealed secrets of its scripts. Their names and
  -- hosts stay: `secrets`.
  IF TG_TABLE_NAME = 'automations' THEN
    old_payload := old_payload - 'secrets_ciphertext' - 'secrets_nonce';
    new_payload := new_payload - 'secrets_ciphertext' - 'secrets_nonce';
  END IF;

  IF TG_TABLE_NAME = 'data_tables' THEN
    subject := (payload ->> 'id')::uuid;
  ELSIF TG_TABLE_NAME = 'data_columns' THEN
    subject := (payload ->> 'table_id')::uuid;
  ELSIF TG_TABLE_NAME = 'relations' THEN
    subject := (payload ->> 'to_table_id')::uuid;
  ELSIF TG_TABLE_NAME = 'attributions' AND payload ->> 'scope' = 'table' THEN
    subject := (payload ->> 'scope_id')::uuid;
  ELSIF TG_TABLE_NAME IN (
    'external_watches', 'external_syncs',
    'webhooks', 'automations', 'views'
  ) THEN
    subject := (payload ->> 'table_id')::uuid;
  ELSIF TG_TABLE_NAME = 'delegated_accesses' THEN
    -- A feed and a view's link pin the view's table, an inbound secret its
    -- automation's; a token, or a whole base's link, no single table.
    IF payload ->> 'view_id' IS NOT NULL THEN
      SELECT table_id INTO subject FROM views WHERE id = (payload ->> 'view_id')::uuid;
    ELSIF payload ->> 'automation_id' IS NOT NULL THEN
      SELECT table_id INTO subject FROM automations
       WHERE id = (payload ->> 'automation_id')::uuid;
    ELSE
      subject := NULL;
    END IF;
  ELSE
    subject := NULL;
  END IF;

  INSERT INTO audit_events (user_id, action, table_id, record_id, old_value, new_value, reason, source, catalog_table)
  VALUES (actor, 'catalog', subject, NULL, old_payload, new_payload, reason, origin, TG_TABLE_NAME);

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

-- A copy of such a view keeps the ids its last refresh read. Without its
-- columns the view is read live, under the new ids, until its next copy,
-- which the application makes as it starts.
SELECT set_config('anygrid.migrate', 'on', true);
UPDATE "external_syncs" SET "columns" = NULL, "watermark" = NULL
 WHERE "table_id" IN (
   SELECT "id" FROM "data_tables"
    WHERE "storage" = 'external'
      AND coalesce(jsonb_array_length("external_key"), 0) = 0
 );

-- What names such a row elsewhere follows it: its new id is, on every
-- engine, the digest of its source's secret and of the id it had.
UPDATE "comments" AS c
   SET "row_id" = md5(s."content_secret" || c."row_id")
  FROM "data_tables" AS t
  JOIN "sources" AS s ON s."id" = t."source_id"
 WHERE c."table_id" = t."id"
   AND t."storage" = 'external'
   AND coalesce(jsonb_array_length(t."external_key"), 0) = 0
   AND c."row_id" ~ '^[0-9a-f]{32}$';
UPDATE "notifications" AS n
   SET "row_id" = md5(s."content_secret" || n."row_id")
  FROM "data_tables" AS t
  JOIN "sources" AS s ON s."id" = t."source_id"
 WHERE n."table_id" = t."id"
   AND t."storage" = 'external'
   AND coalesce(jsonb_array_length(t."external_key"), 0) = 0
   AND n."row_id" ~ '^[0-9a-f]{32}$';
-- A digest's notice named such a row as a uuid until 0192, which wrote it
-- with the hyphens of one.
UPDATE "notification_digest_items" AS d
   SET "row_id" = md5(s."content_secret" || replace(d."row_id", '-', ''))
  FROM "data_tables" AS t
  JOIN "sources" AS s ON s."id" = t."source_id"
 WHERE d."table_id" = t."id"
   AND t."storage" = 'external'
   AND coalesce(jsonb_array_length(t."external_key"), 0) = 0
   AND replace(d."row_id", '-', '') ~ '^[0-9a-f]{32}$';
UPDATE "automation_matches" AS m
   SET "row_id" = md5(s."content_secret" || m."row_id")
  FROM "automations" AS a
  JOIN "data_tables" AS t ON t."id" = a."table_id"
  JOIN "sources" AS s ON s."id" = t."source_id"
 WHERE m."automation_id" = a."id"
   AND t."storage" = 'external'
   AND coalesce(jsonb_array_length(t."external_key"), 0) = 0
   AND m."row_id" ~ '^[0-9a-f]{32}$';
UPDATE "automation_runs" AS r
   SET "row_id" = md5(s."content_secret" || r."row_id")
  FROM "automations" AS a
  JOIN "data_tables" AS t ON t."id" = a."table_id"
  JOIN "sources" AS s ON s."id" = t."source_id"
 WHERE r."automation_id" = a."id"
   AND t."storage" = 'external'
   AND coalesce(jsonb_array_length(t."external_key"), 0) = 0
   AND r."row_id" ~ '^[0-9a-f]{32}$';
UPDATE "deliveries" AS d
   SET "row_id" = md5(s."content_secret" || d."row_id")
  FROM "webhooks" AS w
  JOIN "data_tables" AS t ON t."id" = w."table_id"
  JOIN "sources" AS s ON s."id" = t."source_id"
 WHERE d."webhook_id" = w."id"
   AND t."storage" = 'external'
   AND coalesce(jsonb_array_length(t."external_key"), 0) = 0
   AND d."row_id" ~ '^[0-9a-f]{32}$';
