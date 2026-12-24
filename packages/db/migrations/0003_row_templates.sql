-- What a new row of a table may start from (ADR 0228): a name, and values by
-- field.
CREATE TABLE row_templates (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    table_id uuid NOT NULL,
    name text NOT NULL,
    field_values jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT row_templates_pkey PRIMARY KEY (id),
    CONSTRAINT row_templates_table_id_fkey FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE,
    CONSTRAINT row_templates_values CHECK (jsonb_typeof(field_values) = 'object')
);
CREATE UNIQUE INDEX row_templates_table_name ON row_templates USING btree (table_id, name);

-- The trail's names for a template: which fields it fills, and none of their
-- values. It is read by people a field may be hidden from.
CREATE FUNCTION tableurdb_name_template_fields(payload jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE WHEN payload IS NULL THEN NULL ELSE
    (payload - 'field_values') || jsonb_build_object('fields', (
      SELECT coalesce(jsonb_agg(key ORDER BY key), '[]'::jsonb)
        FROM jsonb_object_keys(payload -> 'field_values') AS key
    )) END;
$$;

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
  IF current_setting('tableurdb.migrate', true) = 'on'
    AND tableurdb_role_owns_store(session_user) THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  BEGIN
    actor := nullif(current_setting('tableurdb.user_id', true), '')::uuid;
  EXCEPTION
    WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'Audit context required';
  END;
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Audit context required';
  END IF;

  reason := nullif(current_setting('tableurdb.reason', true), '');
  origin := left(nullif(current_setting('tableurdb.source', true), ''), 80);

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
  -- hosts stay: `secrets`. A call's headers are named, never their values.
  IF TG_TABLE_NAME = 'automations' THEN
    old_payload := old_payload - 'secrets_ciphertext' - 'secrets_nonce';
    new_payload := new_payload - 'secrets_ciphertext' - 'secrets_nonce';
    IF old_payload ? 'actions' THEN
      old_payload := jsonb_set(
        old_payload,
        '{actions}',
        tableurdb_name_call_headers(old_payload -> 'actions')
      );
    END IF;
    IF new_payload ? 'actions' THEN
      new_payload := jsonb_set(
        new_payload,
        '{actions}',
        tableurdb_name_call_headers(new_payload -> 'actions')
      );
    END IF;
  END IF;

  -- A row template: the fields it fills, never what it puts in them.
  IF TG_TABLE_NAME = 'row_templates' THEN
    old_payload := tableurdb_name_template_fields(old_payload);
    new_payload := tableurdb_name_template_fields(new_payload);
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
    'webhooks', 'automations', 'views', 'row_templates'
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

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE OR UPDATE ON row_templates FOR EACH ROW EXECUTE FUNCTION audit_catalog();
