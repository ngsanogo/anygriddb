-- The whole schema as 0.32.0 starts it (ADR 0222): every table, function,
-- trigger and right of the product, and the rows it ships with. What comes
-- after is one file for each change, and this one is never edited.
SET LOCAL check_function_bodies = off;

-- Types and schemas -------------------------------------------------------

CREATE SCHEMA tableurdb_sync;

CREATE TYPE audit_action AS ENUM (
    'insert',
    'update',
    'delete',
    'submit',
    'lock',
    'unlock',
    'sign',
    'catalog',
    'export',
    'purge',
    'access',
    'open',
    'transition'
);

CREATE TYPE auth_action AS ENUM (
    'login_success',
    'login_failure',
    'logout',
    'session_revoked',
    'factors_cleared',
    'tokens_revoked',
    'account_locked',
    'account_unlocked',
    'password_changed',
    'password_reset_requested',
    'password_reset',
    'settings_changed',
    'account_disabled',
    'sso_unlinked',
    'account_erased',
    'account_updated',
    'operator_mail_sent',
    'account_created',
    'token_created',
    'install_token_issued',
    'install_token_used',
    'account_data_exported',
    'acting_as_started',
    'acting_as_ended',
    'relaxation_enabled',
    'relaxation_disabled',
    'trail_purged',
    'factor_added',
    'proof_failed'
);

CREATE TYPE automation_run_status AS ENUM (
    'success',
    'failed',
    'skipped'
);

CREATE TYPE dashboard_widget_kind AS ENUM (
    'metric',
    'chart',
    'view_embed',
    'pivot'
);

CREATE TYPE email_otp_purpose AS ENUM (
    'enroll',
    'login'
);

CREATE TYPE external_watch_method AS ENUM (
    'column',
    'change_tracking'
);

CREATE TYPE external_write_step AS ENUM (
    'applied',
    'confirmed',
    'abandoned',
    'unverified'
);

CREATE TYPE field_type AS ENUM (
    'text',
    'number',
    'boolean',
    'date',
    'single_select',
    'long_text',
    'relation_one_to_many',
    'relation_many_to_many',
    'attachment',
    'formula',
    'lookup',
    'rollup',
    'datetime',
    'multi_select',
    'email',
    'url',
    'phone',
    'rating',
    'duration',
    'user',
    'created_time',
    'last_modified_time',
    'created_by',
    'last_modified_by',
    'autonumber',
    'button',
    'row_id',
    'color',
    'place',
    'json',
    'row_state'
);

CREATE TYPE job_kind AS ENUM (
    'import',
    'export',
    'duplicate_table',
    'trash_purge',
    'export_snapshot',
    'import_snapshot',
    'import_airtable',
    'duplicate_base',
    'restore_point',
    'restore_base',
    'import_workbook',
    'account_export',
    'convert_column'
);

CREATE TYPE job_status AS ENUM (
    'queued',
    'running',
    'done',
    'failed',
    'cancelled'
);

CREATE TYPE notification_kind AS ENUM (
    'mention',
    'reply',
    'assigned',
    'automation',
    'webhook_disabled',
    'row_changed',
    'account_locked',
    'owner_named',
    'admin_access',
    'role_given',
    'acting_as',
    'role_ending',
    'access_review',
    'acting_as_bases',
    'automation_failed'
);

CREATE TYPE relation_kind AS ENUM (
    'one_to_many',
    'many_to_many'
);

CREATE TYPE role AS ENUM (
    'owner',
    'editor',
    'viewer',
    'commenter',
    'contributor',
    'validator',
    'reader'
);

CREATE TYPE scope AS ENUM (
    'base',
    'table',
    'row',
    'column',
    'instance'
);

CREATE TYPE source_engine AS ENUM (
    'postgres',
    'mysql',
    'mariadb',
    'sqlserver',
    'oracle'
);

CREATE TYPE table_storage AS ENUM (
    'native',
    'external'
);

CREATE TYPE view_type AS ENUM (
    'grid',
    'form',
    'kanban',
    'gallery',
    'calendar',
    'map',
    'timeline',
    'list'
);

CREATE TYPE webauthn_ceremony AS ENUM (
    'register',
    'authenticate'
);

CREATE TYPE webhook_kind AS ENUM (
    'http',
    'smtp'
);

-- Functions ---------------------------------------------------------------

CREATE FUNCTION audit_catalog() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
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

CREATE FUNCTION audit_events_note_acting() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.impersonated_user_id IS NULL THEN
    BEGIN
      NEW.impersonated_user_id := nullif(current_setting('tableurdb.impersonated_user_id', true), '')::uuid;
    EXCEPTION
      WHEN invalid_text_representation THEN
        NEW.impersonated_user_id := NULL;
    END;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION audit_record() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  actor uuid;
  reason text;
  origin text;
  grid_id uuid;
  own uuid;
  chosen text;
  requested text;
  status_only boolean;
  circuit uuid;
  initial_key text;
  old_writable boolean;
  old_delete boolean;
  new_writable boolean;
  from_seal boolean;
  to_writable boolean;
  tr_key text;
  tr_to text;
  changed_cols text[];
  allowed text[];
  col text;
  audit_act text;
BEGIN
  BEGIN
    actor := nullif(current_setting('tableurdb.user_id', true), '')::uuid;
  EXCEPTION
    WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Audit context required';
  END;
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Audit context required';
  END IF;

  BEGIN
    grid_id := nullif(current_setting('tableurdb.table_id', true), '')::uuid;
  EXCEPTION
    WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Audit context required';
  END;
  IF grid_id IS NULL THEN
    RAISE EXCEPTION 'Audit context required';
  END IF;

  reason := nullif(current_setting('tableurdb.reason', true), '');
  origin := left(nullif(current_setting('tableurdb.source', true), ''), 80);

  -- The table written, and not the one the session names: a session can
  -- name any, and what a foreign key changes is another table's.
  IF TG_TABLE_SCHEMA = 'public' THEN
    SELECT t.id INTO own
      FROM data_tables t
     WHERE t.physical_name = TG_TABLE_NAME AND t.storage = 'native';
    grid_id := coalesce(own, grid_id);
  END IF;

  -- A table with no circuit of its own, or that the catalog does not have,
  -- follows the shipped compliance one.
  SELECT c.id INTO circuit FROM status_circuits c WHERE c.table_id = own;
  IF circuit IS NULL THEN
    SELECT c.id INTO circuit FROM status_circuits c
     WHERE c.table_id IS NULL AND c.key = 'compliance';
  END IF;
  IF circuit IS NULL THEN
    RAISE EXCEPTION 'Audit context required';
  END IF;

  SELECT s.key INTO initial_key
    FROM status_states s
   WHERE s.circuit_id = circuit AND s.is_initial
   LIMIT 1;
  IF initial_key IS NULL THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.tableurdb_status IS DISTINCT FROM initial_key THEN
      RAISE EXCEPTION 'Invalid status';
    END IF;
    INSERT INTO audit_events (user_id, action, table_id, record_id, old_value, new_value, reason, source)
    VALUES (actor, 'insert', grid_id, NEW.id, NULL, to_jsonb(NEW), reason, origin);
    RETURN NEW;
  END IF;

  -- A circuit replaced by its owner's function moves the rows of a state
  -- it no longer has (tableurdb_replace_status_circuit, which has refused to move
  -- a sealed one). Only whoever owns the table may: the application's own
  -- role does not, so setting the action alone does nothing.
  IF TG_OP = 'UPDATE'
     AND current_setting('tableurdb.action', true) = 'remap'
     AND pg_has_role(
       current_user,
       (SELECT c.relowner FROM pg_class c WHERE c.oid = TG_RELID),
       'MEMBER'
     ) THEN
    IF (to_jsonb(NEW) - 'tableurdb_status') IS DISTINCT FROM (to_jsonb(OLD) - 'tableurdb_status')
       OR NOT EXISTS (
         SELECT 1 FROM status_states s
          WHERE s.circuit_id = circuit AND s.key = NEW.tableurdb_status
       ) THEN
      RAISE EXCEPTION 'Invalid status';
    END IF;
    INSERT INTO audit_events (user_id, action, table_id, record_id, old_value, new_value, reason, source)
    VALUES (actor, 'transition', grid_id, NEW.id, to_jsonb(OLD), to_jsonb(NEW), reason, origin);
    RETURN NEW;
  END IF;

  SELECT s.row_writable, s.allow_delete, s.seal
    INTO old_writable, old_delete, from_seal
    FROM status_states s
   WHERE s.circuit_id = circuit AND s.key = OLD.tableurdb_status;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF NOT old_delete THEN
      RAISE EXCEPTION 'Row locked';
    END IF;
    INSERT INTO audit_events (user_id, action, table_id, record_id, old_value, new_value, reason, source)
    VALUES (actor, 'delete', grid_id, OLD.id, to_jsonb(OLD), NULL, reason, origin);
    RETURN OLD;
  END IF;

  status_only := (to_jsonb(NEW) - 'tableurdb_status') = (to_jsonb(OLD) - 'tableurdb_status');
  requested := current_setting('tableurdb.action', true);

  IF NEW.tableurdb_status IS DISTINCT FROM OLD.tableurdb_status THEN
    IF NOT status_only THEN
      RAISE EXCEPTION 'Invalid status';
    END IF;
    SELECT tr.key, to_s.key, to_s.row_writable
      INTO tr_key, tr_to, to_writable
      FROM status_transitions tr
      JOIN status_states from_s ON from_s.id = tr.from_state_id
      JOIN status_states to_s ON to_s.id = tr.to_state_id
     WHERE tr.circuit_id = circuit
       AND from_s.key = OLD.tableurdb_status
       AND to_s.key = NEW.tableurdb_status
       AND tr.key = requested
     LIMIT 1;
    IF tr_key IS NULL THEN
      -- Unlock-style: destination writable, source not, flag set, matching unlock transition.
      IF current_setting('tableurdb.unlock', true) = 'on' THEN
        SELECT tr.key, to_s.key, to_s.row_writable
          INTO tr_key, tr_to, to_writable
          FROM status_transitions tr
          JOIN status_states from_s ON from_s.id = tr.from_state_id
          JOIN status_states to_s ON to_s.id = tr.to_state_id
         WHERE tr.circuit_id = circuit
           AND from_s.key = OLD.tableurdb_status
           AND to_s.key = NEW.tableurdb_status
           AND to_s.row_writable
           AND NOT from_s.row_writable
         LIMIT 1;
      END IF;
    END IF;
    IF tr_key IS NULL OR tr_to IS DISTINCT FROM NEW.tableurdb_status THEN
      RAISE EXCEPTION 'Invalid status';
    END IF;
    IF tr_key IN ('submit', 'lock', 'unlock', 'sign') THEN
      audit_act := tr_key;
    ELSE
      audit_act := 'transition';
    END IF;
    chosen := audit_act;
  ELSE
    IF NOT old_writable THEN
      RAISE EXCEPTION 'Row locked';
    END IF;
    SELECT s.writable_fields INTO allowed
      FROM status_states s
     WHERE s.circuit_id = circuit AND s.key = OLD.tableurdb_status;
    IF allowed IS NOT NULL THEN
      -- The fields whose value changed. A system column (`tableurdb_*`, which no
      -- field may be named) is the row's own or a conversion's, not a field.
      SELECT array_agg(n.key) INTO changed_cols
        FROM jsonb_each(to_jsonb(NEW)) n
        JOIN jsonb_each(to_jsonb(OLD)) o ON o.key = n.key
       WHERE n.key <> 'id'
         AND left(n.key, 10) <> 'tableurdb_'
         AND n.value IS DISTINCT FROM o.value;
      IF changed_cols IS NOT NULL THEN
        FOREACH col IN ARRAY changed_cols LOOP
          IF NOT (col = ANY (allowed)) THEN
            RAISE EXCEPTION 'Row locked';
          END IF;
        END LOOP;
      END IF;
    END IF;
    chosen := 'update';
  END IF;

  INSERT INTO audit_events (user_id, action, table_id, record_id, old_value, new_value, reason, source)
  VALUES (actor, chosen::audit_action, grid_id, NEW.id, to_jsonb(OLD), to_jsonb(NEW), reason, origin);
  RETURN NEW;
END;
$$;

CREATE FUNCTION auth_events_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.occurred_at < now() - interval '180 days' THEN
      RETURN OLD;
    END IF;
  ELSIF NEW.id = OLD.id
    AND NEW.occurred_at = OLD.occurred_at
    AND NEW.action = OLD.action
    AND NEW.method IS NOT DISTINCT FROM OLD.method
    AND NEW.detail IS NOT DISTINCT FROM OLD.detail
    AND NEW.xact_id IS NOT DISTINCT FROM OLD.xact_id
    AND NEW.write_order IS NOT DISTINCT FROM OLD.write_order
    AND (NEW.user_id IS NULL OR NEW.user_id = OLD.user_id)
    AND (NEW.actor_id IS NULL OR NEW.actor_id = OLD.actor_id)
    AND (NEW.ip IS NULL OR NEW.ip = OLD.ip) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Auth events are append-only';
END;
$$;

CREATE FUNCTION prevent_audit_tampering() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND TG_TABLE_NAME = 'audit_events'
    AND current_setting('tableurdb.purge_audit', true) = 'on'
    AND tableurdb_role_owns_store(current_user) THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE'
    AND current_setting('tableurdb.anonymize', true) = 'on'
    AND tableurdb_role_owns_store(current_user) THEN
    IF TG_TABLE_NAME = 'row_signatures'
      AND to_jsonb(NEW) - 'user_id' - 'display_name'
        = to_jsonb(OLD) - 'user_id' - 'display_name' THEN
      RETURN NEW;
    END IF;
    IF TG_TABLE_NAME <> 'row_signatures'
      AND to_jsonb(NEW) - 'user_id' - 'impersonated_user_id'
        = to_jsonb(OLD) - 'user_id' - 'impersonated_user_id' THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'Audit immutable';
END;
$$;

CREATE FUNCTION tableurdb_acting_gives_no_role() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  acting text := nullif(current_setting('tableurdb.impersonated_user_id', true), '');
  author text := nullif(current_setting('tableurdb.user_id', true), '');
BEGIN
  IF acting IS NULL OR author IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.user_id::text = author
     OR (NEW.group_id IS NOT NULL AND EXISTS (
       SELECT 1 FROM group_members gm
        WHERE gm.group_id = NEW.group_id AND gm.user_id::text = author
     )) THEN
    RAISE EXCEPTION 'Acting gives no role';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION tableurdb_acting_invites_no_author() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  acting text := nullif(current_setting('tableurdb.impersonated_user_id', true), '');
  author text := nullif(current_setting('tableurdb.user_id', true), '');
BEGIN
  IF acting IS NULL OR author IS NULL THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM users u
     WHERE u.id::text = author AND lower(u.email) = lower(NEW.email)
  ) THEN
    RAISE EXCEPTION 'Acting gives no role';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION tableurdb_add_column(tbl text, col text, field_type text, default_value text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  sql_type text := tableurdb_field_sql_type(field_type);
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  PERFORM tableurdb_assert_field_column(col);
  EXECUTE format('ALTER TABLE %I ADD COLUMN %I %s', tbl, col, sql_type)
    || CASE WHEN default_value IS NULL THEN ''
       ELSE format(' DEFAULT %L::%s', default_value, sql_type) END;
END;
$$;

CREATE FUNCTION tableurdb_add_link_column(tbl text, col text, target text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  PERFORM tableurdb_assert_table_name(target);
  PERFORM tableurdb_assert_field_column(col);
  EXECUTE format('ALTER TABLE %I ADD COLUMN %I uuid REFERENCES %I ("id") ON DELETE SET NULL', tbl, col, target);
END;
$$;

CREATE FUNCTION tableurdb_advance_row_place(tbl text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  EXECUTE format(
    'SELECT setval(''tableurdb_row_position'', ceil(s."top")::bigint) '
    || 'FROM (SELECT max("tableurdb_position") AS "top" FROM %I WHERE "tableurdb_position" <= 9007199254740992) s '
    || 'WHERE ceil(s."top") > (SELECT "last_value" FROM tableurdb_row_position)',
    tbl
  );
END;
$$;

CREATE FUNCTION tableurdb_assert_field_column(col text) RETURNS void
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
BEGIN
  IF col IS NULL OR length(col) > 63 OR col !~ '^[a-z_][a-z0-9_]*$'
    OR col = 'id' OR left(col, 10) = 'tableurdb_' THEN
    RAISE EXCEPTION 'Invalid column name';
  END IF;
END;
$_$;

CREATE FUNCTION tableurdb_assert_table_name(tbl text) RETURNS void
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
BEGIN
  IF tbl IS NULL OR length(tbl) > 63 OR tbl !~ '^[tj]_[a-z0-9_]+$' THEN
    RAISE EXCEPTION 'Invalid table name';
  END IF;
END;
$_$;

CREATE FUNCTION tableurdb_attach_compliance_circuit(target_table uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  template uuid;
BEGIN
  SELECT id INTO template FROM status_circuits
   WHERE table_id IS NULL AND key = 'compliance';
  IF template IS NULL THEN
    RAISE EXCEPTION 'Compliance template missing';
  END IF;
  RETURN tableurdb_duplicate_status_circuit(template, target_table);
END;
$$;

CREATE FUNCTION tableurdb_conversion_add_column(tbl text, col text, field_type text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  PERFORM tableurdb_assert_field_column(col);
  EXECUTE format('ALTER TABLE %I ADD COLUMN %I %s', tbl, left('tableurdb_tmp_' || col, 63), tableurdb_field_sql_type(field_type));
END;
$$;

CREATE FUNCTION tableurdb_conversion_add_marks(tbl text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  EXECUTE format('ALTER TABLE %I ADD COLUMN "tableurdb_tmp_tableurdb_changed" boolean', tbl);
END;
$$;

CREATE FUNCTION tableurdb_conversion_drop_columns(tbl text, col text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  PERFORM tableurdb_assert_field_column(col);
  EXECUTE format('ALTER TABLE %I DROP COLUMN IF EXISTS %I', tbl, left('tableurdb_tmp_' || col, 63));
  EXECUTE format('ALTER TABLE %I DROP COLUMN IF EXISTS "tableurdb_tmp_tableurdb_changed"', tbl);
END;
$$;

CREATE FUNCTION tableurdb_conversion_drop_guard(tbl text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  EXECUTE format('DROP TRIGGER IF EXISTS tableurdb_converting ON %I', tbl);
END;
$$;

CREATE FUNCTION tableurdb_conversion_guard(tbl text, job text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  IF job IS NULL OR job !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Invalid job';
  END IF;
  EXECUTE format(
    'CREATE TRIGGER tableurdb_converting BEFORE INSERT OR UPDATE OR DELETE ON %I '
    || 'FOR EACH STATEMENT EXECUTE FUNCTION tableurdb_refuse_while_converting(%L)',
    tbl, job
  );
END;
$_$;

CREATE FUNCTION tableurdb_conversion_rename_index(tbl text, col text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  PERFORM tableurdb_assert_field_column(col);
  EXECUTE format(
    'ALTER INDEX %I RENAME TO %I',
    tableurdb_index_name(tbl, left('tableurdb_tmp_' || col, 63), 'uq'),
    tableurdb_index_name(tbl, col, 'uq')
  );
END;
$$;

CREATE FUNCTION tableurdb_conversion_switch(tbl text, col text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  PERFORM tableurdb_assert_field_column(col);
  IF tableurdb_signed_rows_holding(tbl, NULL) > 0 THEN
    RAISE EXCEPTION 'Row locked';
  END IF;
  EXECUTE format('ALTER TABLE %I DROP COLUMN IF EXISTS %I', tbl, col);
  EXECUTE format('ALTER TABLE %I RENAME COLUMN %I TO %I', tbl, left('tableurdb_tmp_' || col, 63), col);
END;
$$;

CREATE FUNCTION tableurdb_conversion_unique_index(tbl text, col text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  temp_column text := left('tableurdb_tmp_' || col, 63);
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  PERFORM tableurdb_assert_field_column(col);
  EXECUTE format('CREATE UNIQUE INDEX %I ON %I (%I)', tableurdb_index_name(tbl, temp_column, 'uq'), tbl, temp_column);
END;
$$;

CREATE FUNCTION tableurdb_create_file_index(tbl text, col text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  PERFORM tableurdb_assert_field_column(col);
  EXECUTE format('CREATE INDEX %I ON %I USING gin (%I)', tableurdb_index_name(tbl, col, 'gin'), tbl, col);
END;
$$;

CREATE FUNCTION tableurdb_create_junction(junction text, left_table text, right_table text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM tableurdb_assert_table_name(junction);
  PERFORM tableurdb_assert_table_name(left_table);
  PERFORM tableurdb_assert_table_name(right_table);
  EXECUTE format(
    'CREATE TABLE %I ("left_id" uuid NOT NULL REFERENCES %I ("id") ON DELETE CASCADE, '
    || '"right_id" uuid NOT NULL REFERENCES %I ("id") ON DELETE CASCADE, '
    || 'PRIMARY KEY ("left_id", "right_id"))',
    junction, left_table, right_table
  );
  EXECUTE format('CREATE INDEX %I ON %I ("right_id")', tableurdb_index_name(junction, 'right_id', 'ix'), junction);
  PERFORM tableurdb_hold_junction(format('public.%I', junction)::regclass);
END;
$$;

CREATE FUNCTION tableurdb_create_link_index(tbl text, col text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  PERFORM tableurdb_assert_field_column(col);
  EXECUTE format('CREATE INDEX %I ON %I (%I)', tableurdb_index_name(tbl, col, 'ix'), tbl, col);
END;
$$;

CREATE FUNCTION tableurdb_create_sort_index(tbl text, col text, direction text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  target text := tableurdb_sort_index_target(tbl, col, direction);
BEGIN
  PERFORM set_config('lock_timeout', '2s', true);
  EXECUTE format(
    'CREATE INDEX IF NOT EXISTS %I %s',
    tableurdb_index_name(tbl, col, CASE WHEN direction = 'desc' THEN 'sd' ELSE 'sa' END),
    target
  );
END;
$$;

CREATE FUNCTION tableurdb_create_table(tbl text, columns text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  fields jsonb := columns::jsonb;
  field jsonb;
  defs text := '';
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  IF jsonb_typeof(fields) <> 'array' OR jsonb_array_length(fields) > 500 THEN
    RAISE EXCEPTION 'Invalid column count';
  END IF;
  FOR field IN SELECT value FROM jsonb_array_elements(fields) LOOP
    PERFORM tableurdb_assert_field_column(field->>'name');
    defs := defs || format(', %I %s', field->>'name', tableurdb_field_sql_type(field->>'fieldType'));
  END LOOP;
  EXECUTE format(
    'CREATE TABLE %I ("id" uuid PRIMARY KEY DEFAULT tableurdb_uuidv7(), '
    || '"tableurdb_status" text NOT NULL DEFAULT ''draft'', '
    || '"tableurdb_seq" bigint GENERATED BY DEFAULT AS IDENTITY, '
    || '"tableurdb_position" numeric NOT NULL DEFAULT nextval(''tableurdb_row_position''), '
    || '"tableurdb_created_at" timestamptz NOT NULL DEFAULT now(), '
    || '"tableurdb_updated_at" timestamptz NOT NULL DEFAULT now(), '
    || '"tableurdb_created_by" uuid, "tableurdb_updated_by" uuid%s)',
    tbl, defs
  );
  EXECUTE format('CREATE UNIQUE INDEX %I ON %I ("tableurdb_seq")', tableurdb_index_name(tbl, 'tableurdb_seq', 'ix'), tbl);
  EXECUTE format('CREATE INDEX %I ON %I ("tableurdb_position", "tableurdb_seq")', tableurdb_index_name(tbl, 'tableurdb_position', 'ix'), tbl);
  FOR field IN SELECT value FROM jsonb_array_elements(fields) WHERE value->>'fieldType' = 'attachment' LOOP
    EXECUTE format('CREATE INDEX %I ON %I USING gin (%I)', tableurdb_index_name(tbl, field->>'name', 'gin'), tbl, field->>'name');
  END LOOP;
  EXECUTE format('CREATE TRIGGER tableurdb_stamp BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION tableurdb_stamp()', tbl);
  EXECUTE format('CREATE TRIGGER audit_record AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION audit_record()', tbl);
END;
$$;

CREATE FUNCTION tableurdb_create_unique_index(tbl text, col text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  PERFORM tableurdb_assert_field_column(col);
  EXECUTE format('CREATE UNIQUE INDEX %I ON %I (%I)', tableurdb_index_name(tbl, col, 'uq'), tbl, col);
END;
$$;

CREATE FUNCTION tableurdb_data_table_circuit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM status_circuits WHERE table_id = NEW.id) THEN
    PERFORM tableurdb_attach_compliance_circuit(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION tableurdb_drop_column(tbl text, col text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  held bigint;
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  PERFORM tableurdb_assert_field_column(col);
  held := tableurdb_signed_rows_holding(tbl, col);
  IF held > 0 THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
       WHERE c.conrelid = to_regclass(quote_ident(tbl))
         AND c.contype = 'f' AND a.attname = col
    ) THEN
      RAISE EXCEPTION 'Row locked';
    END IF;
    PERFORM tableurdb_note_structure_loss(tbl, col, held);
  END IF;
  EXECUTE format('ALTER TABLE %I DROP COLUMN IF EXISTS %I', tbl, col);
END;
$$;

CREATE FUNCTION tableurdb_drop_sort_index(tbl text, idx text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  IF left(tbl, 2) <> 't_' OR idx IS NULL
    OR idx !~ '^s[ad]_[a-z0-9_]{1,16}_[0-9a-f]{8}$' THEN
    RAISE EXCEPTION 'Invalid index';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_index x
      JOIN pg_class c ON c.oid = x.indexrelid
     WHERE x.indrelid = to_regclass('public.' || quote_ident(tbl))
       AND c.relname = idx
  ) THEN
    RAISE EXCEPTION 'Invalid index';
  END IF;
  PERFORM set_config('lock_timeout', '2s', true);
  EXECUTE format('DROP INDEX public.%I', idx);
END;
$_$;

CREATE FUNCTION tableurdb_drop_table(tbl text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  held bigint;
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  held := tableurdb_signed_rows_holding(tbl, NULL);
  IF held > 0 THEN
    PERFORM tableurdb_note_structure_loss(tbl, NULL, held);
  END IF;
  EXECUTE format('DROP TABLE IF EXISTS %I', tbl);
END;
$$;

CREATE FUNCTION tableurdb_drop_unique_index(tbl text, col text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  PERFORM tableurdb_assert_field_column(col);
  EXECUTE format('DROP INDEX IF EXISTS %I', tableurdb_index_name(tbl, col, 'uq'));
END;
$$;

CREATE FUNCTION tableurdb_duplicate_status_circuit(source uuid, target_table uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  src status_circuits%ROWTYPE;
  new_id uuid;
  state_map jsonb := '{}'::jsonb;
  st status_states%ROWTYPE;
  tr status_transitions%ROWTYPE;
  new_state uuid;
  new_tr uuid;
  from_new uuid;
  to_new uuid;
BEGIN
  SELECT * INTO src FROM status_circuits WHERE id = source;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Circuit not found';
  END IF;
  IF EXISTS (SELECT 1 FROM status_circuits WHERE table_id = target_table) THEN
    RAISE EXCEPTION 'Table already has a circuit';
  END IF;

  INSERT INTO status_circuits (table_id, key, name, system, duplicated_from_id)
  VALUES (target_table, src.key, src.name, false, src.id)
  RETURNING id INTO new_id;

  FOR st IN
    SELECT * FROM status_states WHERE circuit_id = src.id ORDER BY position, key
  LOOP
    INSERT INTO status_states (
      circuit_id, key, label, is_initial, row_writable, writable_fields,
      allow_delete, seal, position
    ) VALUES (
      new_id, st.key, st.label, st.is_initial, st.row_writable, st.writable_fields,
      st.allow_delete, st.seal, st.position
    ) RETURNING id INTO new_state;
    state_map := state_map || jsonb_build_object(st.id::text, new_state::text);
  END LOOP;

  FOR tr IN
    SELECT * FROM status_transitions WHERE circuit_id = src.id ORDER BY position, key
  LOOP
    from_new := (state_map ->> tr.from_state_id::text)::uuid;
    to_new := (state_map ->> tr.to_state_id::text)::uuid;
    INSERT INTO status_transitions (
      circuit_id, from_state_id, to_state_id, key, label,
      require_reason, require_fields, signature, four_eyes, position
    ) VALUES (
      new_id, from_new, to_new, tr.key, tr.label,
      tr.require_reason, tr.require_fields, tr.signature, tr.four_eyes, tr.position
    ) RETURNING id INTO new_tr;
    INSERT INTO status_transition_grants (transition_id, role_key, made_role_id)
    SELECT new_tr, g.role_key, g.made_role_id
      FROM status_transition_grants g
     WHERE g.transition_id = tr.id;
  END LOOP;

  RETURN new_id;
END;
$$;

CREATE FUNCTION tableurdb_erase_account(target uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
  erased constant uuid := '00000000-0000-0000-0000-000000000000';
BEGIN
  IF target IS NULL OR target = erased
    OR NOT EXISTS (SELECT 1 FROM users WHERE id = target) THEN
    RAISE EXCEPTION 'Invalid account';
  END IF;
  PERFORM set_config('tableurdb.anonymize', 'on', true);
  UPDATE audit_events SET user_id = erased WHERE user_id = target;
  UPDATE audit_events SET impersonated_user_id = erased
   WHERE impersonated_user_id = target;
  UPDATE row_signatures SET user_id = erased, display_name = 'Erased account'
   WHERE user_id = target;
  UPDATE external_writes SET user_id = erased WHERE user_id = target;
  UPDATE external_status_events SET user_id = erased WHERE user_id = target;
  UPDATE auth_events SET ip = NULL
   WHERE (user_id = target OR actor_id = target)
     AND NOT (action = 'account_erased' AND user_id IS NOT DISTINCT FROM target);
  PERFORM set_config('tableurdb.anonymize', '', true);
  IF NOT EXISTS (
    SELECT 1 FROM auth_events WHERE action = 'account_erased' AND user_id = target
  ) THEN
    INSERT INTO auth_events (action, user_id) VALUES ('account_erased', target);
  END IF;
  DELETE FROM users WHERE id = target;
END;
$$;

CREATE FUNCTION tableurdb_field_sql_type(field_type text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
  CASE field_type
    WHEN 'text', 'long_text', 'email', 'url', 'phone', 'color', 'place',
         'single_select' THEN RETURN 'text';
    WHEN 'json' THEN RETURN 'jsonb';
    WHEN 'number', 'rating', 'duration' THEN RETURN 'numeric';
    WHEN 'boolean' THEN RETURN 'boolean';
    WHEN 'date' THEN RETURN 'date';
    WHEN 'datetime' THEN RETURN 'timestamptz';
    WHEN 'multi_select', 'attachment' THEN RETURN 'text[]';
    WHEN 'user' THEN RETURN 'uuid[]';
    WHEN 'relation_one_to_many' THEN RETURN 'uuid';
    ELSE RAISE EXCEPTION 'Invalid column';
  END CASE;
END;
$$;

CREATE FUNCTION tableurdb_hold_junction(junction regclass) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  EXECUTE format(
    'CREATE TRIGGER tableurdb_hold_links_insert AFTER INSERT ON %s REFERENCING NEW TABLE AS tableurdb_new FOR EACH STATEMENT EXECUTE FUNCTION tableurdb_hold_links()',
    junction
  );
  EXECUTE format(
    'CREATE TRIGGER tableurdb_hold_links_update AFTER UPDATE ON %s REFERENCING OLD TABLE AS tableurdb_old NEW TABLE AS tableurdb_new FOR EACH STATEMENT EXECUTE FUNCTION tableurdb_hold_links()',
    junction
  );
  EXECUTE format(
    'CREATE TRIGGER tableurdb_hold_links_delete AFTER DELETE ON %s REFERENCING OLD TABLE AS tableurdb_old FOR EACH STATEMENT EXECUTE FUNCTION tableurdb_hold_links()',
    junction
  );
END;
$$;

CREATE FUNCTION tableurdb_hold_links() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $_$
DECLARE
  one_way boolean;
  side record;
  sealing text[];
  held boolean;
BEGIN
  SELECT coalesce(bool_and(r.inverse_column_id IS NULL), false)
    INTO one_way
    FROM relations r
   WHERE r.junction_name = TG_TABLE_NAME;
  FOR side IN
    SELECT a.attname AS col, format('%I.%I', n.nspname, t.relname) AS linked,
           t.relname AS name
      FROM pg_constraint k
      JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
      JOIN pg_class t ON t.oid = k.confrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE k.conrelid = TG_RELID AND k.contype = 'f'
       AND a.attname IN ('left_id', 'right_id')
  LOOP
    CONTINUE WHEN side.col = 'right_id' AND one_way;
    SELECT coalesce(array_agg(s.key), '{}')
      INTO sealing
      FROM status_states s
     WHERE s.seal AND NOT s.is_initial
       AND s.circuit_id = coalesce(
         (SELECT c.id
            FROM status_circuits c
            JOIN data_tables d ON d.id = c.table_id
           WHERE d.physical_name = side.name AND d.storage = 'native'),
         (SELECT c.id
            FROM status_circuits c
           WHERE c.table_id IS NULL AND c.key = 'compliance')
       );
    CONTINUE WHEN cardinality(sealing) = 0;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
      EXECUTE format(
        'SELECT EXISTS (SELECT 1 FROM tableurdb_new j JOIN %s r ON r."id" = j.%I WHERE r."tableurdb_status" = ANY ($1))',
        side.linked, side.col
      ) INTO held USING sealing;
      IF held THEN
        RAISE EXCEPTION 'Row locked';
      END IF;
    END IF;
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
      EXECUTE format(
        'SELECT EXISTS (SELECT 1 FROM tableurdb_old j JOIN %s r ON r."id" = j.%I WHERE r."tableurdb_status" = ANY ($1))',
        side.linked, side.col
      ) INTO held USING sealing;
      IF held THEN
        RAISE EXCEPTION 'Row locked';
      END IF;
    END IF;
  END LOOP;
  RETURN NULL;
END;
$_$;

CREATE FUNCTION tableurdb_hold_seals() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND NOT EXISTS (SELECT 1 FROM data_tables t WHERE t.id = OLD.table_id) THEN
    RETURN NULL;
  END IF;
  IF EXISTS (
    SELECT 1
      FROM external_status_events e
     WHERE e.table_id = OLD.table_id AND e.row_id = OLD.row_id
       AND e.action IN ('submit', 'lock', 'unlock', 'sign', 'transition', 'resealed')
       AND e.xmin = pg_current_xact_id()::xid
  ) THEN
    RETURN NULL;
  END IF;
  RAISE EXCEPTION 'Row locked';
END;
$$;

CREATE FUNCTION tableurdb_index_name(tbl text, col text, kind text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  hash bigint := 2166136261;
BEGIN
  IF kind NOT IN ('uq', 'ix', 'gin', 'sa', 'sd') THEN
    RAISE EXCEPTION 'Invalid index';
  END IF;
  FOR i IN 1..length(col) LOOP
    hash := ((hash # ascii(substr(col, i, 1))) * 16777619) % 4294967296;
  END LOOP;
  RETURN kind || '_' || substr(tbl, 3, 16) || '_' || lpad(to_hex(hash), 8, '0');
END;
$$;

CREATE FUNCTION tableurdb_keep_table_identity() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.physical_name IS DISTINCT FROM OLD.physical_name
      OR NEW.storage IS DISTINCT FROM OLD.storage THEN
      RAISE EXCEPTION 'Table identity';
    END IF;
    RETURN NEW;
  END IF;
  IF to_regclass(format('public.%I', OLD.physical_name)) IS NOT NULL THEN
    RAISE EXCEPTION 'Table identity';
  END IF;
  RETURN OLD;
END;
$$;

CREATE FUNCTION tableurdb_note_structure_loss(tbl text, col text, held bigint) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $_$
DECLARE
  said text := current_setting('tableurdb.user_id', true);
  actor uuid;
  grid uuid;
BEGIN
  IF said ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT id INTO actor FROM users WHERE id = said::uuid;
  END IF;
  SELECT id INTO grid FROM data_tables WHERE physical_name = tbl;
  INSERT INTO audit_events (user_id, action, table_id, catalog_table, new_value, reason, source)
  VALUES (
    coalesce(actor, '00000000-0000-0000-0000-000000000000'::uuid),
    'catalog',
    grid,
    'structure',
    jsonb_build_object('dropped', jsonb_build_object(
      'table', tbl, 'column', col, 'lockedOrSignedRows', held
    )),
    'Locked or signed rows were in what was dropped',
    'structure'
  );
END;
$_$;

CREATE FUNCTION tableurdb_purge_audit_events(days integer, at_time timestamp with time zone, batch integer) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
DECLARE
  gone integer;
  kept text;
  chooser uuid;
  moment timestamptz;
  cutoff timestamptz;
BEGIN
  IF days IS NULL OR days < 365 OR days > 3650
    OR batch IS NULL OR batch < 1 OR batch > 5000
    OR at_time IS NULL THEN
    RAISE EXCEPTION 'Invalid purge';
  END IF;
  SELECT value #>> '{}', updated_by INTO kept, chooser
    FROM instance_settings WHERE key = 'auditRetentionDays';
  IF kept IS NULL OR kept !~ '^[0-9]{1,4}$' OR kept::integer = 0 OR days < kept::integer THEN
    RETURN 0;
  END IF;
  moment := least(at_time, now());
  cutoff := moment - days * interval '86400 seconds';
  PERFORM set_config('tableurdb.purge_audit', 'on', true);
  DELETE FROM audit_events
   WHERE id IN (
     SELECT id FROM audit_events
      WHERE occurred_at < cutoff
      ORDER BY occurred_at
      LIMIT batch
   );
  GET DIAGNOSTICS gone = ROW_COUNT;
  PERFORM set_config('tableurdb.purge_audit', '', true);
  IF gone > 0 THEN
    INSERT INTO audit_events (user_id, action, new_value, source, occurred_at)
    VALUES (
      coalesce(chooser, '00000000-0000-0000-0000-000000000000'::uuid),
      'purge',
      jsonb_build_object(
        'events', gone,
        'before', to_char(cutoff AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'days', days
      ),
      'retention',
      moment
    );
  END IF;
  RETURN gone;
END;
$_$;

CREATE FUNCTION tableurdb_purge_auth_events(days integer, at_time timestamp with time zone) RETURNS TABLE(gone integer, chooser uuid)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
DECLARE
  kept text;
  cutoff timestamptz;
BEGIN
  IF days IS NULL OR days < 180 OR days > 365 OR at_time IS NULL THEN
    RAISE EXCEPTION 'Invalid purge';
  END IF;
  SELECT value #>> '{}', updated_by INTO kept, chooser
    FROM instance_settings WHERE key = 'authRetentionDays';
  -- Never less than the instance keeps: 365 days when nobody chose.
  IF days < coalesce(
    CASE WHEN kept ~ '^[0-9]{1,4}$' THEN kept::integer END, 365
  ) THEN
    gone := 0;
    chooser := NULL;
    RETURN NEXT;
    RETURN;
  END IF;
  cutoff := least(at_time, now()) - (days + 1) * interval '86400 seconds';
  DELETE FROM auth_events WHERE occurred_at < cutoff;
  GET DIAGNOSTICS gone = ROW_COUNT;
  IF gone > 0 THEN
    INSERT INTO auth_events (action, actor_id, detail)
    VALUES ('trail_purged', chooser, gone::text);
  END IF;
  RETURN NEXT;
END;
$_$;

CREATE FUNCTION tableurdb_refuse_while_converting() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF current_setting('tableurdb.converting', true) IS NOT DISTINCT FROM TG_ARGV[0] THEN
    RETURN NULL;
  END IF;
  IF EXISTS (
    SELECT 1 FROM jobs
    WHERE id = TG_ARGV[0]::uuid AND status IN ('queued', 'running')
  ) THEN
    RAISE EXCEPTION 'Table converting';
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION tableurdb_rights_changed() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM pg_notify(
    'tableurdb_realtime',
    '{"c":"rights","m":"{\"type\":\"rights\"}"}'
  );
  RETURN NULL;
END;
$$;

CREATE FUNCTION tableurdb_role_owns_store(candidate name) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  SELECT pg_has_role(candidate, c.relowner, 'MEMBER')
    FROM pg_class c
   WHERE c.oid = 'public.audit_events'::regclass
$$;

CREATE FUNCTION tableurdb_row_positions(lo numeric, hi numeric, n integer) RETURNS numeric[]
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  step numeric;
  digits integer;
  result numeric[] := '{}';
BEGIN
  IF n IS NULL OR n < 1 THEN
    RETURN result;
  END IF;
  FOR i IN 1..n LOOP
    IF hi IS NULL THEN
      result := result || nextval('tableurdb_row_position')::numeric;
    ELSIF lo IS NULL THEN
      result := result || (ceil(hi) - 1 - n + i);
    ELSIF lo >= hi THEN
      result := result || hi;
    ELSE
      IF step IS NULL THEN
        step := (hi - lo) / (n + 1);
        -- Rounded to 10^-digits, each place is off by a quarter of a step
        -- at most: the places stay apart and inside the gap.
        digits := greatest(0, ceil(-log(step / 2)))::integer;
      END IF;
      result := result || trim_scale(round(lo + step * i, digits));
    END IF;
  END LOOP;
  RETURN result;
END;
$$;

CREATE FUNCTION tableurdb_save_status_circuit(target_table uuid, definition jsonb, remap jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
DECLARE
  said text := current_setting('tableurdb.user_id', true);
  actor uuid;
  grid data_tables%ROWTYPE;
  former status_circuits%ROWTYPE;
  moves jsonb := coalesce(remap, '{}'::jsonb);
  states jsonb := definition -> 'states';
  steps jsonb := definition -> 'steps';
  pair record;
  sealed record;
  held bigint;
  new_id uuid;
  st jsonb;
  tr jsonb;
  new_state uuid;
  new_tr uuid;
  ids jsonb := '{}'::jsonb;
  place integer := 0;
  given text;
  first_before text;
  first_after text;
  was_sealing text[];
  first_sealed boolean;
BEGIN
  IF said ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT id INTO actor FROM users WHERE id = said::uuid;
  END IF;
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Audit context required';
  END IF;
  SELECT * INTO grid FROM data_tables WHERE id = target_table FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Table not found';
  END IF;
  -- A client's rows are named by their key: a table without one has no
  -- states to keep.
  IF grid.storage = 'external'
     AND coalesce(jsonb_array_length(grid.external_key), 0) = 0 THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  -- The definition's shape: 1 to 30 states, one of them the first, keys
  -- each once and written as a key is, at most 60 steps between them.
  IF jsonb_typeof(states) IS DISTINCT FROM 'array'
     OR jsonb_array_length(states) NOT BETWEEN 1 AND 30
     OR jsonb_typeof(steps) IS DISTINCT FROM 'array'
     OR jsonb_array_length(steps) > 60
     OR jsonb_typeof(moves) <> 'object'
     OR coalesce(btrim(definition ->> 'name'), '') = ''
     OR char_length(definition ->> 'name') > 60 THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;
  IF (SELECT count(*) FROM jsonb_array_elements(states) s
       WHERE (s ->> 'initial')::boolean) <> 1
     OR (SELECT count(DISTINCT s ->> 'key') FROM jsonb_array_elements(states) s)
        <> jsonb_array_length(states)
     OR EXISTS (
       SELECT 1 FROM jsonb_array_elements(states) s
        WHERE NOT (s ->> 'key') ~ '^[a-z][a-z0-9_]{0,63}$'
     )
     OR EXISTS (
       SELECT 1 FROM jsonb_array_elements(steps) t
        WHERE NOT (t ->> 'key') ~ '^[a-z][a-z0-9_]{0,63}$'
           OR NOT EXISTS (
             SELECT 1 FROM jsonb_array_elements(states) s
              WHERE s ->> 'key' = t ->> 'from'
           )
           OR NOT EXISTS (
             SELECT 1 FROM jsonb_array_elements(states) s
              WHERE s ->> 'key' = t ->> 'to'
           )
           OR t ->> 'from' = t ->> 'to'
           OR coalesce(t ->> 'signature', 'none') NOT IN ('none', 'password', 'step_up')
     ) THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;
  FOR pair IN SELECT key, value FROM jsonb_each_text(moves) LOOP
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(states) s WHERE s ->> 'key' = pair.value
    ) THEN
      RAISE EXCEPTION 'Invalid status';
    END IF;
  END LOOP;

  SELECT * INTO former FROM status_circuits WHERE table_id = target_table FOR UPDATE;
  SELECT s.key INTO first_before
    FROM status_states s
    JOIN status_circuits c ON c.id = s.circuit_id
   WHERE s.is_initial
     AND (c.id = former.id
          OR (former.id IS NULL AND c.table_id IS NULL AND c.key = 'compliance'));
  SELECT coalesce(array_agg(s.key), '{}'), coalesce(bool_or(s.is_initial), false)
    INTO was_sealing, first_sealed
    FROM status_states s
    JOIN status_circuits c ON c.id = s.circuit_id
   WHERE s.seal
     AND (c.id = former.id
          OR (former.id IS NULL AND c.table_id IS NULL AND c.key = 'compliance'));
  IF former.id IS NOT NULL THEN
    -- A state that seals and that this definition loosens (drops, unseals,
    -- or lets write or delete) must hold no row. A step into it under way
    -- is not counted until it commits: the save waits for the writes under
    -- way to where the table's states are kept, and holds the next ones
    -- until it commits, so that the count below sees every step taken.
    IF EXISTS (
      SELECT 1 FROM status_states f
       WHERE f.circuit_id = former.id AND f.seal
         AND NOT EXISTS (
           SELECT 1 FROM jsonb_array_elements(states) s
            WHERE s ->> 'key' = f.key
              AND (s ->> 'seal')::boolean
              AND NOT (s ->> 'writable')::boolean
              AND NOT (s ->> 'delete')::boolean
         )
    ) THEN
      IF grid.storage = 'external' THEN
        LOCK TABLE external_statuses IN SHARE MODE;
      ELSE
        EXECUTE format('LOCK TABLE %I IN SHARE MODE', grid.physical_name);
      END IF;
    END IF;
    -- A sealed row stays sealed: never moved, and its state stays a sealed
    -- one that neither writes nor deletes.
    FOR sealed IN
      SELECT key FROM status_states WHERE circuit_id = former.id AND seal
    LOOP
      IF moves ? sealed.key THEN
        RAISE EXCEPTION 'Row locked';
      END IF;
      IF grid.storage = 'external' THEN
        -- Only a row a step sealed, or is sealing: one shown sealed on
        -- values nothing sealed may leave (an earlier version let it in).
        SELECT count(*) INTO held FROM external_statuses
         WHERE table_id = target_table AND status = sealed.key
           AND (fingerprint IS NOT NULL OR fenced_from IS NOT NULL);
      ELSE
        EXECUTE format('SELECT count(*) FROM %I WHERE "tableurdb_status" = $1', grid.physical_name)
          INTO held USING sealed.key;
      END IF;
      IF held > 0 AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(states) s
         WHERE s ->> 'key' = sealed.key
           AND (s ->> 'seal')::boolean
           AND NOT (s ->> 'writable')::boolean
           AND NOT (s ->> 'delete')::boolean
      ) THEN
        RAISE EXCEPTION 'Row locked';
      END IF;
    END LOOP;
    DELETE FROM status_circuits WHERE id = former.id;
  END IF;

  INSERT INTO status_circuits (table_id, key, name, system, duplicated_from_id)
  VALUES (target_table, 'custom', btrim(definition ->> 'name'), false, NULL)
  RETURNING id INTO new_id;

  FOR st IN SELECT value FROM jsonb_array_elements(states) LOOP
    INSERT INTO status_states (
      circuit_id, key, label, is_initial, row_writable, writable_fields,
      allow_delete, seal, position
    ) VALUES (
      new_id, st ->> 'key', left(btrim(st ->> 'label'), 100),
      (st ->> 'initial')::boolean, (st ->> 'writable')::boolean,
      CASE
        WHEN jsonb_typeof(st -> 'writableFields') = 'array'
          THEN ARRAY(SELECT jsonb_array_elements_text(st -> 'writableFields'))
        ELSE NULL
      END,
      (st ->> 'delete')::boolean, (st ->> 'seal')::boolean, place
    ) RETURNING id INTO new_state;
    ids := ids || jsonb_build_object(st ->> 'key', new_state::text);
    place := place + 1;
  END LOOP;

  place := 0;
  FOR tr IN SELECT value FROM jsonb_array_elements(steps) LOOP
    INSERT INTO status_transitions (
      circuit_id, from_state_id, to_state_id, key, label,
      require_reason, require_fields, signature, four_eyes, position
    ) VALUES (
      new_id, (ids ->> (tr ->> 'from'))::uuid, (ids ->> (tr ->> 'to'))::uuid,
      tr ->> 'key', left(btrim(tr ->> 'label'), 100),
      coalesce((tr ->> 'reason')::boolean, false),
      coalesce(ARRAY(SELECT jsonb_array_elements_text(tr -> 'fields')), '{}'),
      coalesce(tr ->> 'signature', 'none'),
      coalesce((tr ->> 'fourEyes')::boolean, false),
      place
    ) RETURNING id INTO new_tr;
    FOR given IN SELECT jsonb_array_elements_text(coalesce(tr -> 'roles', '[]')) LOOP
      INSERT INTO status_transition_grants (transition_id, role_key)
      VALUES (new_tr, given);
    END LOOP;
    FOR given IN SELECT jsonb_array_elements_text(coalesce(tr -> 'madeRoles', '[]')) LOOP
      INSERT INTO status_transition_grants (transition_id, made_role_id)
      VALUES (new_tr, given::uuid);
    END LOOP;
    place := place + 1;
  END LOOP;

  -- A new row starts in the first state. Said only when it changes: the
  -- table waits for whoever reads it.
  SELECT s ->> 'key' INTO first_after
    FROM jsonb_array_elements(states) s WHERE (s ->> 'initial')::boolean;
  IF grid.storage <> 'external' AND first_after IS DISTINCT FROM first_before THEN
    EXECUTE format(
      'ALTER TABLE %I ALTER COLUMN "tableurdb_status" SET DEFAULT %L',
      grid.physical_name, first_after
    );
  END IF;

  -- A client's row is shown sealed only on values a step sealed. Its
  -- first state, which every row with no entry is in, does not start to
  -- seal; and no row is left in a state that seals without its seal:
  -- neither one a state that held it is made to seal, nor one moved
  -- there. A row a step is sealing (fenced) is its step's; one an earlier
  -- version left so is left as it was. A step into a state that seals
  -- from now on, or that rows are moved to, is not seen until it commits:
  -- the save waits for the writes under way to the entries of a client's
  -- rows, and holds the next ones until it commits.
  IF grid.storage = 'external' AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(states) s
     WHERE (s ->> 'seal')::boolean
       AND (NOT ((s ->> 'key') = ANY (was_sealing))
            OR EXISTS (
              SELECT 1 FROM jsonb_each_text(moves) m
               WHERE m.value = s ->> 'key'
            ))
  ) THEN
    LOCK TABLE external_statuses IN SHARE MODE;
  END IF;
  IF grid.storage = 'external' AND (
    (NOT first_sealed AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(states) s
       WHERE (s ->> 'initial')::boolean AND (s ->> 'seal')::boolean
    ))
    OR EXISTS (
      SELECT 1 FROM external_statuses e
        JOIN jsonb_array_elements(states) s
          ON s ->> 'key' = coalesce(moves ->> e.status, e.status)
       WHERE e.table_id = target_table
         AND (s ->> 'seal')::boolean
         AND NOT e.status = ANY (was_sealing)
         AND e.fingerprint IS NULL
         AND e.fenced_from IS NULL
    )
  ) THEN
    RAISE EXCEPTION 'State holds rows';
  END IF;

  PERFORM set_config('tableurdb.action', 'remap', true);
  FOR pair IN SELECT key, value FROM jsonb_each_text(moves) LOOP
    IF grid.storage = 'external' THEN
      -- Each entry moved is a step on its row's own trail, as a row of
      -- TableurDB's is on the change trail: who saved the circuit, and from
      -- which state to which. A sealed state is never moved (above).
      WITH moved AS (
        UPDATE external_statuses SET status = pair.value, version = version + 1
         WHERE table_id = target_table AND status = pair.key
        RETURNING row_id, fingerprint
      )
      INSERT INTO external_status_events
        (user_id, table_id, row_id, action, fingerprint, detail, source)
      SELECT actor, target_table, moved.row_id, 'remapped', moved.fingerprint,
             jsonb_build_object('from', pair.key, 'to', pair.value), 'structure'
        FROM moved;
    ELSE
      EXECUTE format('UPDATE %I SET "tableurdb_status" = $1 WHERE "tableurdb_status" = $2', grid.physical_name)
        USING pair.value, pair.key;
    END IF;
  END LOOP;
  PERFORM set_config('tableurdb.action', '', true);

  -- No row is left in a state the circuit does not have. A client's row
  -- with no entry is in the first state, whichever it is.
  IF grid.storage = 'external' THEN
    SELECT count(*) INTO held FROM external_statuses
     WHERE table_id = target_table
       AND status NOT IN (SELECT key FROM status_states WHERE circuit_id = new_id);
  ELSE
    EXECUTE format(
      'SELECT count(*) FROM %I WHERE "tableurdb_status" NOT IN (SELECT key FROM status_states WHERE circuit_id = $1)',
      grid.physical_name
    ) INTO held USING new_id;
  END IF;
  IF held > 0 THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  INSERT INTO audit_events (user_id, action, table_id, catalog_table, old_value, new_value, source)
  VALUES (
    actor,
    'catalog',
    target_table,
    'status_circuits',
    CASE WHEN former.id IS NULL THEN NULL ELSE jsonb_build_object('circuit', former.key, 'name', former.name) END,
    jsonb_build_object('circuit', 'custom', 'definition', definition, 'remap', moves),
    'structure'
  );
  RETURN new_id;
END;
$_$;

CREATE FUNCTION tableurdb_sealing_states(tbl text) RETURNS text[]
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT coalesce(array_agg(s.key), '{}')
    FROM status_states s
   WHERE s.seal
     AND s.circuit_id = coalesce(
       (SELECT c.id
          FROM status_circuits c
          JOIN data_tables t ON t.id = c.table_id
         WHERE t.physical_name = tbl),
       (SELECT c.id
          FROM status_circuits c
         WHERE c.table_id IS NULL AND c.key = 'compliance')
     );
$$;

CREATE FUNCTION tableurdb_set_column_default(tbl text, col text, field_type text, default_value text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  PERFORM tableurdb_assert_field_column(col);
  IF default_value IS NULL THEN
    EXECUTE format('ALTER TABLE %I ALTER COLUMN %I DROP DEFAULT', tbl, col);
  ELSE
    EXECUTE format('ALTER TABLE %I ALTER COLUMN %I SET DEFAULT %L::%s', tbl, col, default_value, tableurdb_field_sql_type(field_type));
  END IF;
END;
$$;

CREATE FUNCTION tableurdb_set_row_number(tbl text, last_number text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  IF last_number IS NULL OR last_number !~ '^[0-9]{1,19}$' THEN
    RAISE EXCEPTION 'Invalid row number';
  END IF;
  PERFORM setval(
    pg_get_serial_sequence(format('%I', tbl), 'tableurdb_seq'),
    greatest(last_number::bigint, 1)
  );
END;
$_$;

CREATE FUNCTION tableurdb_signed_rows_holding(tbl text, col text) RETURNS bigint
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
DECLARE
  rel regclass;
  held bigint := 0;
  linked bigint;
  side record;
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  IF col IS NOT NULL THEN
    PERFORM tableurdb_assert_field_column(col);
  END IF;
  rel := to_regclass(format('public.%I', tbl));
  IF rel IS NULL THEN
    RETURN 0;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_attribute
     WHERE attrelid = rel AND attname = 'tableurdb_status' AND NOT attisdropped
  ) THEN
    IF col IS NULL THEN
      EXECUTE format('SELECT count(*) FROM %s WHERE "tableurdb_status" = ANY ($1)', rel)
        INTO held USING tableurdb_sealing_states(tbl);
    ELSIF EXISTS (
      SELECT 1 FROM pg_attribute
       WHERE attrelid = rel AND attname = col AND NOT attisdropped
    ) THEN
      EXECUTE format(
        'SELECT count(*) FROM %s WHERE "tableurdb_status" = ANY ($1) AND %I IS NOT NULL',
        rel, col
      ) INTO held USING tableurdb_sealing_states(tbl);
    END IF;
    RETURN held;
  END IF;
  FOR side IN
    SELECT c.confrelid::regclass AS linked_table, r.relname AS name, a.attname AS col
      FROM pg_constraint c
      JOIN pg_class r ON r.oid = c.confrelid
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
     WHERE c.conrelid = rel AND c.contype = 'f'
       AND EXISTS (
         SELECT 1 FROM pg_attribute s
          WHERE s.attrelid = c.confrelid AND s.attname = 'tableurdb_status'
            AND NOT s.attisdropped
       )
  LOOP
    EXECUTE format(
      'SELECT count(*) FROM %s j JOIN %s r ON r."id" = j.%I WHERE r."tableurdb_status" = ANY ($1)',
      rel, side.linked_table, side.col
    ) INTO linked USING tableurdb_sealing_states(side.name);
    held := held + linked;
  END LOOP;
  RETURN held;
END;
$_$;

CREATE FUNCTION tableurdb_sort_index_target(tbl text, col text, direction text) RETURNS text
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  sql_type regtype;
  value text;
BEGIN
  PERFORM tableurdb_assert_table_name(tbl);
  PERFORM tableurdb_assert_field_column(col);
  IF left(tbl, 2) <> 't_' THEN
    RAISE EXCEPTION 'Invalid table name';
  END IF;
  IF direction IS NULL OR direction NOT IN ('asc', 'desc') THEN
    RAISE EXCEPTION 'Invalid index';
  END IF;
  SELECT a.atttypid::regtype INTO sql_type
    FROM pg_attribute a
   WHERE a.attrelid = to_regclass('public.' || quote_ident(tbl))
     AND a.attname = col AND a.attnum > 0 AND NOT a.attisdropped;
  IF sql_type = 'text'::regtype THEN
    value := format('lower(nullif(%I, %L))', col, '');
  ELSIF sql_type IN ('numeric'::regtype, 'date'::regtype, 'timestamptz'::regtype) THEN
    value := format('%I', col);
  ELSIF sql_type = 'boolean'::regtype THEN
    value := format('(CASE WHEN %I THEN 1 ELSE 0 END)', col);
  ELSE
    RAISE EXCEPTION 'Invalid column';
  END IF;
  RETURN format(
    'ON public.%I (%s%s, "tableurdb_position", "tableurdb_seq")',
    tbl, value, CASE WHEN direction = 'desc' THEN ' DESC NULLS LAST' ELSE '' END
  );
END;
$$;

CREATE FUNCTION tableurdb_stamp() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  actor uuid;
  keeping boolean;
BEGIN
  BEGIN
    actor := nullif(current_setting('tableurdb.user_id', true), '')::uuid;
  EXCEPTION
    WHEN invalid_text_representation THEN
      actor := NULL;
  END;
  keeping := coalesce(current_setting('tableurdb.keep_row_state', true), '') = 'on';
  IF TG_OP = 'INSERT' THEN
    IF keeping THEN
      RETURN NEW;
    END IF;
    NEW.tableurdb_created_by := coalesce(NEW.tableurdb_created_by, actor);
    NEW.tableurdb_updated_by := actor;
    NEW.tableurdb_updated_at := now();
    RETURN NEW;
  END IF;
  NEW.tableurdb_seq := OLD.tableurdb_seq;
  NEW.tableurdb_created_at := OLD.tableurdb_created_at;
  NEW.tableurdb_created_by := OLD.tableurdb_created_by;
  IF nullif(current_setting('tableurdb.converting', true), '') IS NOT NULL THEN
    IF current_setting('tableurdb.conversion_stamp', true) = 'on' THEN
      NEW.tableurdb_updated_at := now();
      NEW.tableurdb_updated_by := actor;
    ELSE
      NEW.tableurdb_updated_at := OLD.tableurdb_updated_at;
      NEW.tableurdb_updated_by := OLD.tableurdb_updated_by;
    END IF;
    RETURN NEW;
  END IF;
  IF NOT keeping
     AND (to_jsonb(NEW) - 'tableurdb_status' - 'tableurdb_updated_at' - 'tableurdb_updated_by' - 'tableurdb_position')
     IS DISTINCT FROM (to_jsonb(OLD) - 'tableurdb_status' - 'tableurdb_updated_at' - 'tableurdb_updated_by' - 'tableurdb_position') THEN
    NEW.tableurdb_updated_at := now();
    NEW.tableurdb_updated_by := actor;
  ELSE
    NEW.tableurdb_updated_at := OLD.tableurdb_updated_at;
    NEW.tableurdb_updated_by := OLD.tableurdb_updated_by;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION tableurdb_uuidv7() RETURNS uuid
    LANGUAGE sql PARALLEL SAFE
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  -- 48 bits of Unix time in milliseconds over the first six bytes of a
  -- random v4 UUID, then version 7 (bits 52 and 53 turn 0100 into 0111).
  SELECT encode(
    set_bit(
      set_bit(
        overlay(
          uuid_send(gen_random_uuid())
          PLACING substring(
            int8send(floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint)
            FROM 3
          )
          FROM 1 FOR 6
        ),
        52, 1
      ),
      53, 1
    ),
    'hex'
  )::uuid
$$;

CREATE FUNCTION tableurdb_view_rule_changed() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "attributions" a
    WHERE a."view_ids" IS NOT NULL AND a."view_ids" @> ARRAY[OLD."id"]
  ) THEN
    PERFORM pg_notify(
      'tableurdb_realtime',
      '{"c":"rights","m":"{\"type\":\"rights\"}"}'
    );
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION trail_take_order() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT tableurdb_role_owns_store(current_user) THEN
    NEW.xact_id := pg_current_xact_id();
    NEW.write_order := nextval('audit_events_write_order_seq');
  END IF;
  RETURN NEW;
END;
$$;

-- Tables ------------------------------------------------------------------

CREATE TABLE access_review_lines (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    review_id uuid NOT NULL,
    place integer NOT NULL,
    attribution_id uuid NOT NULL,
    scope text NOT NULL,
    base_id uuid,
    base_name text,
    table_id uuid,
    table_name text,
    user_id uuid,
    group_id uuid,
    group_name text,
    role text,
    made_role_id uuid,
    made_role_name text,
    instance_role text,
    ends_at timestamp with time zone,
    answer text,
    answered_by uuid,
    answered_at timestamp with time zone,
    note text,
    now_at_close text,
    CONSTRAINT access_review_lines_answer CHECK ((answer = ANY (ARRAY['keep'::text, 'remove'::text]))),
    CONSTRAINT access_review_lines_answered CHECK (((answer IS NULL) = (answered_at IS NULL))),
    CONSTRAINT access_review_lines_note CHECK ((char_length(note) <= 500)),
    CONSTRAINT access_review_lines_now_at_close CHECK ((now_at_close = ANY (ARRAY['same'::text, 'changed'::text, 'gone'::text]))),
    CONSTRAINT access_review_lines_scope CHECK ((scope = ANY (ARRAY['base'::text, 'table'::text, 'instance'::text])))
);

CREATE TABLE access_reviews (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    name text NOT NULL,
    base_ids uuid[],
    administration boolean NOT NULL,
    due_at timestamp with time zone NOT NULL,
    started_by uuid,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    reminded_at timestamp with time zone,
    closed_by uuid,
    closed_at timestamp with time zone,
    CONSTRAINT access_reviews_name CHECK (((char_length(name) >= 1) AND (char_length(name) <= 200)))
);

CREATE TABLE account_attributes (
    user_id uuid NOT NULL,
    key text NOT NULL,
    "values" text[] NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT account_attributes_values CHECK ((((cardinality("values") >= 1) AND (cardinality("values") <= 20)) AND (array_position("values", NULL::text) IS NULL) AND (length(array_to_string("values", ''::text)) <= 4000)))
);

CREATE TABLE alert_optouts (
    user_id uuid NOT NULL,
    kind text NOT NULL,
    CONSTRAINT alert_optouts_kind_check CHECK ((kind = ANY (ARRAY['backup_late'::text, 'backup_failed'::text, 'storage_full'::text, 'certificate_expiring'::text, 'source_unreachable'::text, 'failures'::text, 'indexes_waiting'::text])))
);

CREATE TABLE attachments (
    key text NOT NULL,
    table_id uuid NOT NULL,
    filename text NOT NULL,
    mime text NOT NULL,
    size bigint NOT NULL,
    width integer,
    height integer,
    thumb_key text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    staged_share_id uuid,
    staged_until timestamp with time zone,
    released_at timestamp with time zone,
    CONSTRAINT attachments_staged_together CHECK (((staged_share_id IS NULL) = (staged_until IS NULL)))
);

CREATE TABLE attributions (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    user_id uuid,
    role role,
    scope scope NOT NULL,
    scope_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    group_id uuid,
    made_role_id uuid,
    row_filter jsonb,
    field_access jsonb,
    ends_at timestamp with time zone,
    given_by uuid,
    instance_role text,
    view_ids uuid[],
    CONSTRAINT attributions_field_access CHECK (((field_access IS NULL) OR (jsonb_typeof(field_access) = 'object'::text))),
    CONSTRAINT attributions_instance_person CHECK ((((scope)::text <> 'instance'::text) OR (user_id IS NOT NULL))),
    CONSTRAINT attributions_instance_role CHECK ((((scope)::text = 'instance'::text) = (instance_role IS NOT NULL))),
    CONSTRAINT attributions_instance_role_known CHECK (((instance_role IS NULL) OR (instance_role = ANY (ARRAY['administrator'::text, 'support'::text, 'auditor'::text, 'account_manager'::text, 'source_manager'::text])))),
    CONSTRAINT attributions_one_role CHECK ((num_nonnulls(role, made_role_id, instance_role) = 1)),
    CONSTRAINT attributions_one_subject CHECK (((user_id IS NULL) <> (group_id IS NULL))),
    CONSTRAINT attributions_rules_on_a_table CHECK ((((scope)::text = 'table'::text) OR ((row_filter IS NULL) AND (field_access IS NULL)))),
    CONSTRAINT attributions_scope CHECK (((scope)::text = ANY (ARRAY['instance'::text, 'base'::text, 'table'::text]))),
    CONSTRAINT attributions_scope_id CHECK ((((scope)::text = 'instance'::text) = (scope_id IS NULL))),
    CONSTRAINT attributions_views_on_a_table CHECK (((view_ids IS NULL) OR ((scope)::text = 'table'::text)))
);

CREATE TABLE audit_events (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid NOT NULL,
    action audit_action NOT NULL,
    table_id uuid,
    record_id uuid,
    old_value jsonb,
    new_value jsonb,
    reason text,
    source text,
    xact_id xid8 DEFAULT pg_current_xact_id(),
    catalog_table text,
    impersonated_user_id uuid,
    write_order bigint
);

CREATE SEQUENCE audit_events_write_order_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE audit_events_write_order_seq OWNED BY audit_events.write_order;

CREATE TABLE auth_events (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    action auth_action NOT NULL,
    user_id uuid,
    actor_id uuid,
    method text,
    detail text,
    ip text,
    xact_id xid8 DEFAULT pg_current_xact_id(),
    write_order bigint DEFAULT nextval('audit_events_write_order_seq'::regclass)
);

CREATE TABLE automation_matches (
    automation_id uuid NOT NULL,
    row_id text NOT NULL
);

CREATE TABLE automation_run_pace (
    automation_id uuid NOT NULL,
    started_minute timestamp with time zone NOT NULL,
    started integer NOT NULL,
    reserved_minute timestamp with time zone NOT NULL,
    reserved integer NOT NULL,
    dropped_told_at timestamp with time zone,
    CONSTRAINT automation_run_pace_reserved_check CHECK ((reserved >= 0)),
    CONSTRAINT automation_run_pace_started_check CHECK ((started >= 0))
);

CREATE TABLE automation_runs (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    automation_id uuid NOT NULL,
    row_id text,
    trigger text NOT NULL,
    status automation_run_status NOT NULL,
    steps jsonb,
    error text,
    depth integer DEFAULT 0 NOT NULL,
    triggered_by uuid,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone
);

CREATE TABLE automations (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    table_id uuid NOT NULL,
    name text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    trigger jsonb NOT NULL,
    actions jsonb NOT NULL,
    created_by uuid,
    next_run_at timestamp with time zone,
    last_run_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    secrets jsonb DEFAULT '[]'::jsonb NOT NULL,
    secrets_ciphertext bytea,
    secrets_nonce bytea,
    failure_told_at timestamp with time zone
);

CREATE TABLE backup_codes (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    user_id uuid NOT NULL,
    code_hash text NOT NULL,
    used_at timestamp with time zone
);

CREATE TABLE backup_runs (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    started_at timestamp with time zone NOT NULL,
    finished_at timestamp with time zone DEFAULT now() NOT NULL,
    succeeded boolean NOT NULL,
    bytes bigint,
    encrypted boolean DEFAULT false NOT NULL,
    name text NOT NULL,
    origin text DEFAULT 'script'::text NOT NULL,
    asked_by uuid,
    failure text,
    CONSTRAINT backup_runs_failure_check CHECK ((failure = ANY (ARRAY['folder'::text, 'room'::text, 'database'::text, 'files'::text, 'interrupted'::text, 'other'::text]))),
    CONSTRAINT backup_runs_origin_check CHECK ((origin = ANY (ARRAY['script'::text, 'schedule'::text, 'person'::text])))
);

CREATE TABLE backup_service (
    id boolean DEFAULT true NOT NULL,
    seen_at timestamp with time zone,
    free_bytes bigint,
    trouble text,
    files_elsewhere boolean DEFAULT false NOT NULL,
    fixed_recipient text,
    fixed_keep_days integer,
    running_since timestamp with time zone,
    asked_at timestamp with time zone,
    asked_by uuid,
    CONSTRAINT backup_service_id_check CHECK (id),
    CONSTRAINT backup_service_trouble_check CHECK ((trouble = ANY (ARRAY['folder'::text, 'sign_in'::text])))
);

CREATE TABLE bases (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    description text,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    home_source_id uuid,
    home_schema text,
    purge_started_at timestamp with time zone,
    workspace_id uuid NOT NULL,
    CONSTRAINT bases_home_pair CHECK (((home_source_id IS NULL) = (home_schema IS NULL)))
);

CREATE TABLE comments (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    table_id uuid NOT NULL,
    row_id text NOT NULL,
    author_id uuid NOT NULL,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    parent_id uuid,
    updated_at timestamp with time zone,
    deleted_at timestamp with time zone,
    resolved_at timestamp with time zone,
    resolved_by uuid
);

CREATE TABLE dashboard_widgets (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    dashboard_id uuid NOT NULL,
    kind dashboard_widget_kind NOT NULL,
    title text NOT NULL,
    x integer DEFAULT 0 NOT NULL,
    y integer DEFAULT 0 NOT NULL,
    w integer DEFAULT 4 NOT NULL,
    h integer DEFAULT 3 NOT NULL,
    config jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE dashboards (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    base_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE data_columns (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    table_id uuid NOT NULL,
    name text NOT NULL,
    field_type field_type NOT NULL,
    config jsonb,
    physical_name text NOT NULL,
    require_reason boolean DEFAULT false NOT NULL,
    label text NOT NULL,
    description text,
    "position" integer DEFAULT 0 NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    is_unique boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    deleted_with uuid,
    external_type text,
    external_writable boolean DEFAULT false NOT NULL,
    external_insertable boolean DEFAULT false NOT NULL,
    external_side boolean DEFAULT false NOT NULL,
    external_control_plane boolean DEFAULT false NOT NULL,
    required boolean DEFAULT false NOT NULL,
    purge_started_at timestamp with time zone
);

CREATE TABLE data_tables (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    base_id uuid NOT NULL,
    name text NOT NULL,
    physical_name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    description text,
    "position" integer DEFAULT 0 NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    storage table_storage DEFAULT 'native'::table_storage NOT NULL,
    source_id uuid,
    external_schema text,
    external_name text,
    external_key jsonb,
    external_update boolean DEFAULT false NOT NULL,
    external_insert boolean DEFAULT false NOT NULL,
    external_delete boolean DEFAULT false NOT NULL,
    external_side text,
    folder_id uuid,
    trail_reads boolean DEFAULT false NOT NULL,
    purge_started_at timestamp with time zone,
    CONSTRAINT data_tables_external CHECK (((storage = 'external'::table_storage) = ((source_id IS NOT NULL) AND (external_schema IS NOT NULL) AND (external_name IS NOT NULL) AND COALESCE((jsonb_typeof(external_key) = 'array'::text), false)))),
    CONSTRAINT data_tables_external_writes CHECK (((storage = 'external'::table_storage) OR (NOT (external_update OR external_insert OR external_delete))))
);

CREATE TABLE delegated_accesses (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    kind text NOT NULL,
    author_id uuid NOT NULL,
    name text NOT NULL,
    secret_hash text NOT NULL,
    permissions text[],
    base_ids uuid[],
    client_id uuid,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    ends_at timestamp with time zone,
    last_used_at timestamp with time zone,
    revoked_at timestamp with time zone,
    view_id uuid,
    base_id uuid,
    automation_id uuid,
    allow_copy boolean,
    embed_origins jsonb,
    password_hash text,
    password_failures integer,
    password_locked_until timestamp with time zone,
    CONSTRAINT delegated_accesses_admin_name CHECK (((kind <> 'admin_token'::text) OR ((char_length(name) >= 1) AND (char_length(name) <= 100)))),
    CONSTRAINT delegated_accesses_admin_permissions CHECK (((kind <> 'admin_token'::text) OR ((permissions IS NOT NULL) AND (cardinality(permissions) > 0) AND (permissions <@ ARRAY['accounts'::text, 'invitations'::text, 'settings'::text])))),
    CONSTRAINT delegated_accesses_application_client CHECK (((kind = 'application'::text) = (client_id IS NOT NULL))),
    CONSTRAINT delegated_accesses_automation_kind CHECK (((automation_id IS NULL) OR (kind = 'inbound_hook'::text))),
    CONSTRAINT delegated_accesses_base_permissions CHECK (((kind <> ALL (ARRAY['api_token'::text, 'application'::text])) OR (permissions IS NULL) OR (permissions <@ ARRAY['rows.read'::text, 'rows.comment'::text, 'rows.write'::text, 'rows.delete'::text, 'rows.lock'::text, 'rows.transition'::text, 'data.export'::text, 'api.access'::text, 'data.import'::text, 'publish'::text, 'views.manage'::text, 'dashboards.manage'::text, 'schema.manage'::text, 'automations.manage'::text, 'webhooks.manage'::text, 'members.manage'::text, 'base.manage'::text]))),
    CONSTRAINT delegated_accesses_embed_origins CHECK (((embed_origins IS NULL) OR ((jsonb_typeof(embed_origins) = 'array'::text) AND (jsonb_array_length(embed_origins) <= 20)))),
    CONSTRAINT delegated_accesses_feed CHECK (((kind <> 'feed'::text) OR ((view_id IS NOT NULL) AND (base_id IS NULL)))),
    CONSTRAINT delegated_accesses_inbound_hook CHECK (((kind <> 'inbound_hook'::text) OR (automation_id IS NOT NULL))),
    CONSTRAINT delegated_accesses_kind_check CHECK ((kind = ANY (ARRAY['api_token'::text, 'application'::text, 'admin_token'::text, 'scim_token'::text, 'feed'::text, 'link'::text, 'inbound_hook'::text]))),
    CONSTRAINT delegated_accesses_link CHECK (((kind <> 'link'::text) OR (((view_id IS NULL) <> (base_id IS NULL)) AND (allow_copy IS NOT NULL) AND (password_failures IS NOT NULL) AND (password_failures >= 0) AND (password_failures < 10)))),
    CONSTRAINT delegated_accesses_link_only CHECK (((kind = 'link'::text) OR ((base_id IS NULL) AND (allow_copy IS NULL) AND (embed_origins IS NULL) AND (password_hash IS NULL) AND (password_failures IS NULL) AND (password_locked_until IS NULL)))),
    CONSTRAINT delegated_accesses_token_end CHECK (((kind <> ALL (ARRAY['api_token'::text, 'application'::text, 'admin_token'::text, 'scim_token'::text])) OR (ends_at IS NOT NULL))),
    CONSTRAINT delegated_accesses_view_kinds CHECK (((view_id IS NULL) OR (kind = ANY (ARRAY['feed'::text, 'link'::text]))))
);

CREATE TABLE deliveries (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    webhook_id uuid,
    integration_id uuid,
    origin text GENERATED ALWAYS AS (
CASE
    WHEN (webhook_id IS NOT NULL) THEN 'webhook'::text
    ELSE 'integration'::text
END) STORED,
    event text NOT NULL,
    event_id uuid,
    subject text DEFAULT ''::text NOT NULL,
    row_id text,
    payload jsonb,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    response_status integer,
    error text,
    next_attempt_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone,
    CONSTRAINT deliveries_attempts CHECK ((attempts >= 0)),
    CONSTRAINT deliveries_one_origin CHECK ((num_nonnulls(webhook_id, integration_id) = 1)),
    CONSTRAINT deliveries_status CHECK ((status = ANY (ARRAY['pending'::text, 'success'::text, 'failed'::text])))
);

CREATE TABLE email_factors (
    user_id uuid NOT NULL,
    confirmed_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE email_otp_codes (
    user_id uuid NOT NULL,
    purpose email_otp_purpose NOT NULL,
    code_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    send_count integer DEFAULT 1 NOT NULL,
    window_start timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE emergency_access (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    base_id uuid NOT NULL,
    user_id uuid NOT NULL,
    reason text NOT NULL,
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    ended_at timestamp with time zone,
    CONSTRAINT emergency_access_reason_check CHECK (((length(btrim(reason)) >= 1) AND (length(btrim(reason)) <= 500)))
);

CREATE UNLOGGED TABLE ephemeral_locks (
    key text NOT NULL,
    owner text NOT NULL,
    expires_at timestamp with time zone NOT NULL
);

CREATE TABLE external_enrichment_values (
    table_id uuid NOT NULL,
    row_id text NOT NULL,
    "values" jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid
);

CREATE TABLE external_status_events (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid,
    table_id uuid NOT NULL,
    row_id text NOT NULL,
    action text NOT NULL,
    fingerprint text,
    detail jsonb,
    reason text,
    source text,
    xact_id xid8 DEFAULT pg_current_xact_id(),
    write_order bigint DEFAULT nextval('audit_events_write_order_seq'::regclass),
    CONSTRAINT external_status_events_action_check CHECK ((action ~ '^[a-z][a-z0-9_]{0,63}$'::text))
);

CREATE TABLE external_statuses (
    table_id uuid NOT NULL,
    row_id text NOT NULL,
    status text NOT NULL,
    sealed jsonb,
    fingerprint text,
    sealed_at timestamp with time zone,
    version integer DEFAULT 0 NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    checked_at timestamp with time zone,
    drift jsonb,
    drift_at timestamp with time zone,
    seal_format smallint DEFAULT 3 NOT NULL,
    fenced_from text,
    CONSTRAINT external_statuses_fenced_from_check CHECK ((fenced_from ~ '^[a-z][a-z0-9_]{0,63}$'::text)),
    CONSTRAINT external_statuses_seal_format CHECK ((seal_format = ANY (ARRAY[1, 2, 3]))),
    CONSTRAINT external_statuses_sealed CHECK (((sealed_at IS NULL) OR (fingerprint IS NOT NULL)))
);

CREATE TABLE external_syncs (
    table_id uuid NOT NULL,
    interval_minutes integer DEFAULT 15 NOT NULL,
    columns jsonb,
    synced_at timestamp with time zone,
    row_count bigint,
    duration_ms integer,
    changes integer DEFAULT 0 NOT NULL,
    error_code text,
    error_at timestamp with time zone,
    version integer DEFAULT 0 NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    sync_mode text DEFAULT 'full'::text NOT NULL,
    change_column text,
    watermark text,
    last_full_at timestamp with time zone,
    refresh_count integer DEFAULT 0 NOT NULL,
    full_every integer DEFAULT 24 NOT NULL,
    CONSTRAINT external_syncs_full_every_check CHECK (((full_every >= 1) AND (full_every <= 10080))),
    CONSTRAINT external_syncs_interval_minutes_check CHECK (((interval_minutes >= 1) AND (interval_minutes <= 10080))),
    CONSTRAINT external_syncs_sync_mode_check CHECK ((sync_mode = ANY (ARRAY['full'::text, 'incremental'::text])))
);

CREATE TABLE external_watches (
    table_id uuid NOT NULL,
    method external_watch_method NOT NULL,
    column_name text,
    interval_seconds integer DEFAULT 30 NOT NULL,
    cursor jsonb,
    version integer DEFAULT 0 NOT NULL,
    checked_at timestamp with time zone,
    changed_at timestamp with time zone,
    changes integer DEFAULT 0 NOT NULL,
    error_code text,
    error_at timestamp with time zone,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT external_watches_column CHECK (((method = 'column'::external_watch_method) = (column_name IS NOT NULL))),
    CONSTRAINT external_watches_interval_seconds_check CHECK (((interval_seconds >= 5) AND (interval_seconds <= 86400)))
);

CREATE TABLE external_write_steps (
    write_id uuid NOT NULL,
    step external_write_step NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    detail jsonb,
    xact_id xid8 DEFAULT pg_current_xact_id(),
    write_order bigint DEFAULT nextval('audit_events_write_order_seq'::regclass),
    id uuid DEFAULT gen_random_uuid() NOT NULL
);

CREATE TABLE external_writes (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid NOT NULL,
    table_id uuid NOT NULL,
    source_id uuid NOT NULL,
    row_id text,
    action audit_action NOT NULL,
    old_value jsonb,
    new_value jsonb,
    reason text,
    source text,
    restores uuid,
    xact_id xid8 DEFAULT pg_current_xact_id(),
    write_order bigint DEFAULT nextval('audit_events_write_order_seq'::regclass),
    CONSTRAINT external_writes_action_check CHECK ((action = ANY (ARRAY['insert'::audit_action, 'update'::audit_action, 'delete'::audit_action])))
);

CREATE TABLE group_members (
    group_id uuid NOT NULL,
    user_id uuid NOT NULL
);

CREATE TABLE groups (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    display_name text NOT NULL,
    external_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    provider text,
    description text,
    workspace_id uuid,
    CONSTRAINT groups_provider_check CHECK (((provider IS NULL) OR (provider = 'scim'::text)))
);

CREATE TABLE installation_tokens (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    token_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE instance_alerts (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    kind text NOT NULL,
    subject text DEFAULT ''::text NOT NULL,
    detail jsonb DEFAULT '{}'::jsonb NOT NULL,
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    notified_at timestamp with time zone,
    closed_at timestamp with time zone,
    CONSTRAINT instance_alerts_kind_check CHECK ((kind = ANY (ARRAY['backup_late'::text, 'backup_failed'::text, 'storage_full'::text, 'certificate_expiring'::text, 'source_unreachable'::text, 'failures'::text, 'indexes_waiting'::text])))
);

CREATE TABLE instance_integrations (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    provider text NOT NULL,
    name text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    config jsonb DEFAULT '{}'::jsonb NOT NULL,
    secrets_ciphertext bytea,
    secrets_nonce bytea,
    events jsonb DEFAULT '[]'::jsonb NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    consecutive_failures integer DEFAULT 0 NOT NULL,
    last_delivery_at timestamp with time zone,
    last_error text,
    rate_window_started_at timestamp with time zone,
    rate_sent integer DEFAULT 0 NOT NULL,
    suppressed_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    CONSTRAINT instance_integrations_failures CHECK ((consecutive_failures >= 0)),
    CONSTRAINT instance_integrations_name_length CHECK (((char_length(name) >= 1) AND (char_length(name) <= 80))),
    CONSTRAINT instance_integrations_rate CHECK (((rate_sent >= 0) AND (suppressed_count >= 0))),
    CONSTRAINT instance_integrations_secrets_pair CHECK (((secrets_ciphertext IS NULL) = (secrets_nonce IS NULL))),
    CONSTRAINT instance_integrations_status CHECK ((status = ANY (ARRAY['active'::text, 'error'::text, 'disabled'::text])))
);

CREATE TABLE instance_logo (
    id boolean DEFAULT true NOT NULL,
    content_type text NOT NULL,
    bytes bytea NOT NULL,
    version text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT instance_logo_bytes_check CHECK (((octet_length(bytes) >= 1) AND (octet_length(bytes) <= 262144))),
    CONSTRAINT instance_logo_content_type_check CHECK ((content_type = ANY (ARRAY['image/png'::text, 'image/jpeg'::text, 'image/webp'::text]))),
    CONSTRAINT instance_logo_id_check CHECK (id),
    CONSTRAINT instance_logo_version_check CHECK ((version ~ '^[0-9a-f]{16}$'::text))
);

CREATE TABLE instance_oidc (
    id boolean DEFAULT true NOT NULL,
    issuer text NOT NULL,
    client_id text NOT NULL,
    client_secret_ciphertext bytea NOT NULL,
    client_secret_nonce bytea NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    trusts_addresses boolean DEFAULT false NOT NULL,
    tls_ca text,
    CONSTRAINT instance_oidc_client_id_check CHECK (((length(client_id) >= 1) AND (length(client_id) <= 512))),
    CONSTRAINT instance_oidc_id_check CHECK (id),
    CONSTRAINT instance_oidc_issuer_check CHECK (((length(issuer) >= 1) AND (length(issuer) <= 2048)))
);

CREATE TABLE instance_saml (
    id boolean DEFAULT true NOT NULL,
    entry_point text NOT NULL,
    issuer text NOT NULL,
    idp_cert text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    trusts_addresses boolean DEFAULT false NOT NULL,
    CONSTRAINT instance_saml_entry_point_check CHECK (((length(entry_point) >= 1) AND (length(entry_point) <= 2048))),
    CONSTRAINT instance_saml_id_check CHECK (id),
    CONSTRAINT instance_saml_idp_cert_check CHECK (((length(idp_cert) >= 1) AND (length(idp_cert) <= 16384))),
    CONSTRAINT instance_saml_issuer_check CHECK (((length(issuer) >= 1) AND (length(issuer) <= 1024)))
);

CREATE TABLE instance_settings (
    key text NOT NULL,
    value jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid
);

CREATE TABLE instance_siem (
    id boolean DEFAULT true NOT NULL,
    url text NOT NULL,
    secret_ciphertext bytea NOT NULL,
    secret_nonce bytea NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    CONSTRAINT instance_siem_singleton CHECK (id)
);

CREATE TABLE instance_smtp (
    id boolean DEFAULT true NOT NULL,
    host text NOT NULL,
    port integer DEFAULT 587 NOT NULL,
    username text,
    from_address text NOT NULL,
    password_ciphertext bytea,
    password_nonce bytea,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    tls_ca text,
    CONSTRAINT instance_smtp_from_address_check CHECK (((length(from_address) >= 3) AND (length(from_address) <= 320))),
    CONSTRAINT instance_smtp_host_check CHECK (((length(host) >= 1) AND (length(host) <= 253))),
    CONSTRAINT instance_smtp_id_check CHECK (id),
    CONSTRAINT instance_smtp_password_pair CHECK ((((password_ciphertext IS NULL) AND (password_nonce IS NULL)) OR ((password_ciphertext IS NOT NULL) AND (password_nonce IS NOT NULL)))),
    CONSTRAINT instance_smtp_port_check CHECK (((port >= 1) AND (port <= 65535))),
    CONSTRAINT instance_smtp_username_check CHECK (((username IS NULL) OR ((length(username) >= 1) AND (length(username) <= 320))))
);

CREATE TABLE instance_syslog (
    id boolean DEFAULT true NOT NULL,
    host text NOT NULL,
    port integer NOT NULL,
    ca text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    CONSTRAINT instance_syslog_port_check CHECK (((port >= 1) AND (port <= 65535))),
    CONSTRAINT instance_syslog_singleton CHECK (id)
);

CREATE TABLE integration_schedules (
    integration_id uuid NOT NULL,
    schedule text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE invitations (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    base_id uuid NOT NULL,
    email text NOT NULL,
    role role,
    token_hash text NOT NULL,
    invited_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    accepted_at timestamp with time zone,
    made_role_id uuid,
    CONSTRAINT invitations_one_role CHECK (((role IS NULL) <> (made_role_id IS NULL)))
);

CREATE TABLE jobs (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    kind job_kind NOT NULL,
    status job_status DEFAULT 'queued'::job_status NOT NULL,
    user_id uuid,
    base_id uuid,
    table_id uuid,
    input jsonb NOT NULL,
    result jsonb,
    error text,
    progress_done integer DEFAULT 0 NOT NULL,
    progress_total integer,
    attempts integer DEFAULT 0 NOT NULL,
    cancel_requested boolean DEFAULT false NOT NULL,
    lease_until timestamp with time zone,
    file_key text,
    file_expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    started_at timestamp with time zone,
    finished_at timestamp with time zone,
    error_code text,
    error_detail text,
    token_id uuid,
    checkpoint jsonb
);

CREATE UNLOGGED TABLE live_sockets (
    process_id uuid NOT NULL,
    user_id uuid NOT NULL,
    open integer NOT NULL,
    seen_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT live_sockets_open_check CHECK ((open > 0))
);

CREATE TABLE login_challenges (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    user_id uuid NOT NULL,
    token_hash text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sign_on text,
    sign_on_sid text,
    must_end_at timestamp with time zone,
    bind_issuer text,
    bind_subject text,
    CONSTRAINT login_challenges_binding_whole CHECK ((((bind_issuer IS NULL) = (bind_subject IS NULL)) AND ((bind_subject IS NULL) OR (sign_on IS NOT NULL)))),
    CONSTRAINT login_challenges_sign_on_check CHECK ((sign_on = ANY (ARRAY['oidc'::text, 'saml'::text])))
);

CREATE TABLE made_roles (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    name text NOT NULL,
    permissions jsonb NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT made_roles_name_check CHECK (((name = btrim(name)) AND ((char_length(name) >= 1) AND (char_length(name) <= 60)))),
    CONSTRAINT made_roles_permissions_check CHECK (((jsonb_typeof(permissions) = 'array'::text) AND (permissions @> '["rows.read"]'::jsonb) AND (permissions <@ '["rows.read", "rows.comment", "rows.write", "rows.delete", "rows.lock", "rows.transition", "data.export", "api.access", "data.import", "publish", "views.manage", "dashboards.manage", "schema.manage", "automations.manage", "webhooks.manage", "members.manage", "base.manage"]'::jsonb)))
);

CREATE TABLE notification_defaults (
    event text NOT NULL,
    channels jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    CONSTRAINT notification_defaults_channels CHECK (((jsonb_typeof(channels) = 'array'::text) AND (channels <@ '["in_app", "email_immediate", "email_daily", "email_weekly"]'::jsonb))),
    CONSTRAINT notification_defaults_event CHECK ((event = ANY (ARRAY['mention'::text, 'reply'::text, 'assigned'::text, 'automation'::text, 'automation_failed'::text, 'webhook_disabled'::text, 'row_changed'::text, 'role_given'::text, 'owner_named'::text, 'role_ending'::text, 'access_review'::text, 'account_locked'::text, 'admin_access'::text, 'acting_as'::text, 'acting_as_bases'::text, 'password_changed'::text, 'factors_removed'::text, 'factor_added'::text, 'sso_linked'::text, 'locked'::text, 'inactive_soon'::text, 'inactive_disabled'::text])))
);

CREATE TABLE notification_digest_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    event text NOT NULL,
    period text NOT NULL,
    table_id uuid,
    row_id text,
    payload jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notification_digest_event CHECK ((event = ANY (ARRAY['mention'::text, 'reply'::text, 'assigned'::text, 'automation'::text, 'automation_failed'::text, 'webhook_disabled'::text, 'row_changed'::text, 'role_given'::text, 'owner_named'::text, 'role_ending'::text, 'access_review'::text, 'account_locked'::text, 'admin_access'::text, 'acting_as'::text, 'acting_as_bases'::text, 'password_changed'::text, 'factors_removed'::text, 'factor_added'::text, 'sso_linked'::text, 'locked'::text, 'inactive_soon'::text, 'inactive_disabled'::text]))),
    CONSTRAINT notification_digest_period CHECK ((period = ANY (ARRAY['daily'::text, 'weekly'::text])))
);

CREATE TABLE notification_mutes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    base_id uuid,
    table_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notification_mutes_target CHECK ((((base_id IS NOT NULL) AND (table_id IS NULL)) OR ((base_id IS NOT NULL) AND (table_id IS NOT NULL))))
);

CREATE TABLE notification_preferences (
    user_id uuid NOT NULL,
    event text NOT NULL,
    channels jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notification_preferences_channels CHECK (((jsonb_typeof(channels) = 'array'::text) AND (channels <@ '["in_app", "email_immediate", "email_daily", "email_weekly"]'::jsonb))),
    CONSTRAINT notification_preferences_event CHECK ((event = ANY (ARRAY['mention'::text, 'reply'::text, 'assigned'::text, 'automation'::text, 'automation_failed'::text, 'webhook_disabled'::text, 'row_changed'::text, 'role_given'::text, 'owner_named'::text, 'role_ending'::text, 'access_review'::text, 'account_locked'::text, 'admin_access'::text, 'acting_as'::text, 'acting_as_bases'::text, 'password_changed'::text, 'factors_removed'::text, 'factor_added'::text, 'sso_linked'::text, 'locked'::text, 'inactive_soon'::text, 'inactive_disabled'::text])))
);

CREATE TABLE notifications (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    user_id uuid NOT NULL,
    kind notification_kind NOT NULL,
    actor_id uuid,
    table_id uuid,
    row_id text,
    comment_id uuid,
    data jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    read_at timestamp with time zone
);

CREATE TABLE oauth_authorization_codes (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    code_hash text NOT NULL,
    client_id uuid NOT NULL,
    user_id uuid NOT NULL,
    redirect_uri text NOT NULL,
    code_challenge text NOT NULL,
    code_challenge_method text NOT NULL,
    base_ids uuid[] NOT NULL,
    read_only boolean DEFAULT false NOT NULL,
    allow_delete boolean DEFAULT true NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    access_id uuid,
    CONSTRAINT oauth_authorization_codes_code_challenge_method_check CHECK ((code_challenge_method = 'S256'::text))
);

CREATE TABLE oauth_clients (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    client_id text NOT NULL,
    name text NOT NULL,
    secret_hash text NOT NULL,
    redirect_uris text[] NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    revoked_at timestamp with time zone
);

CREATE TABLE oauth_refresh_tokens (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    token_hash text NOT NULL,
    client_id uuid NOT NULL,
    user_id uuid NOT NULL,
    access_id uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE oauth_states (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    state_hash text NOT NULL,
    kind text NOT NULL,
    verifier_ciphertext bytea NOT NULL,
    verifier_nonce bytea NOT NULL,
    expires_at timestamp with time zone NOT NULL
);

CREATE TABLE password_hashes (
    user_id uuid NOT NULL,
    hash text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE password_resets (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    user_id uuid NOT NULL,
    token_hash text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone
);

CREATE TABLE person_attributes (
    key text NOT NULL,
    label text NOT NULL,
    scim_field text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT person_attributes_key CHECK ((key ~ '^[a-z][a-z0-9_]{0,39}$'::text)),
    CONSTRAINT person_attributes_label CHECK (((length(btrim(label)) >= 1) AND (length(btrim(label)) <= 60))),
    CONSTRAINT person_attributes_scim CHECK ((scim_field = ANY (ARRAY['department'::text, 'division'::text, 'organization'::text, 'costCenter'::text])))
);

CREATE TABLE pins (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    user_id uuid NOT NULL,
    base_id uuid,
    table_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT pins_check CHECK ((num_nonnulls(base_id, table_id) = 1))
);

CREATE UNLOGGED TABLE rate_windows (
    key text NOT NULL,
    window_start timestamp with time zone NOT NULL,
    hits integer NOT NULL,
    CONSTRAINT rate_windows_hits_check CHECK ((hits > 0)),
    CONSTRAINT rate_windows_key_check CHECK ((char_length(key) <= 200))
);

CREATE TABLE recent_tables (
    user_id uuid NOT NULL,
    table_id uuid NOT NULL,
    opened_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE relations (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    from_column_id uuid NOT NULL,
    to_table_id uuid NOT NULL,
    kind relation_kind NOT NULL,
    junction_name text,
    inverse_column_id uuid
);

CREATE TABLE relaxations (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    key text NOT NULL,
    source_id uuid,
    consequence integer NOT NULL,
    enabled_by uuid,
    enabled_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT relaxations_consequence_check CHECK ((consequence > 0)),
    CONSTRAINT relaxations_key CHECK ((key = ANY (ARRAY['source.plaintext'::text, 'notify.private_networks'::text]))),
    CONSTRAINT relaxations_scope CHECK (((key = 'source.plaintext'::text) = (source_id IS NOT NULL)))
);

CREATE TABLE release_status (
    id boolean DEFAULT true NOT NULL,
    current text NOT NULL,
    latest text NOT NULL,
    newer boolean NOT NULL,
    url text NOT NULL,
    checked_at timestamp with time zone NOT NULL,
    dismissed_version text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT release_status_current_semver CHECK ((current ~ '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'::text)),
    CONSTRAINT release_status_dismissed_semver CHECK (((dismissed_version IS NULL) OR (dismissed_version ~ '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'::text))),
    CONSTRAINT release_status_id_check CHECK (id),
    CONSTRAINT release_status_latest_semver CHECK ((latest ~ '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'::text)),
    CONSTRAINT release_status_url_http CHECK ((url ~ '^https://'::text))
);

CREATE TABLE restore_points (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    base_id uuid NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    file_key text NOT NULL,
    size bigint NOT NULL,
    rows bigint NOT NULL,
    files integer NOT NULL,
    note text,
    CONSTRAINT restore_points_files_check CHECK ((files >= 0)),
    CONSTRAINT restore_points_note_check CHECK (((char_length(note) >= 1) AND (char_length(note) <= 200))),
    CONSTRAINT restore_points_rows_check CHECK ((rows >= 0)),
    CONSTRAINT restore_points_size_check CHECK ((size >= 0))
);

CREATE TABLE role_end_notices (
    attribution_id uuid NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    told_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE row_signatures (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    user_id uuid NOT NULL,
    table_id uuid NOT NULL,
    record_id text NOT NULL,
    display_name text NOT NULL,
    meaning text NOT NULL,
    signed_at timestamp with time zone DEFAULT now() NOT NULL,
    fingerprint text,
    xact_id xid8 DEFAULT pg_current_xact_id(),
    write_order bigint DEFAULT nextval('audit_events_write_order_seq'::regclass)
);

CREATE TABLE sessions (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    user_id uuid NOT NULL,
    token_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    stepped_up_at timestamp with time zone,
    impersonated_user_id uuid,
    impersonate_until timestamp with time zone,
    sign_on text,
    sign_on_sid text,
    must_end_at timestamp with time zone,
    CONSTRAINT sessions_sign_on_check CHECK ((sign_on = ANY (ARRAY['oidc'::text, 'saml'::text])))
);

CREATE TABLE sign_in_failures (
    address_digest bytea NOT NULL,
    failed integer NOT NULL,
    locked_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT sign_in_failures_address_digest_check CHECK ((octet_length(address_digest) = 32)),
    CONSTRAINT sign_in_failures_failed_check CHECK ((failed > 0))
);

CREATE TABLE sign_in_feeds (
    collector text NOT NULL,
    sent_order bigint NOT NULL,
    horizon_order bigint,
    horizon_xact xid8,
    early_at timestamp with time zone,
    early_id uuid,
    early_done boolean DEFAULT true NOT NULL,
    sent_at timestamp with time zone,
    failed_at timestamp with time zone,
    CONSTRAINT sign_in_feeds_collector_check CHECK ((collector = ANY (ARRAY['siem'::text, 'syslog'::text])))
);

CREATE TABLE signup_requests (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    email text NOT NULL,
    display_name text NOT NULL,
    password_hash text NOT NULL,
    token_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE source_load_minute (
    source_id uuid NOT NULL,
    minute timestamp with time zone NOT NULL,
    kind text NOT NULL,
    ops integer DEFAULT 0 NOT NULL,
    errors integer DEFAULT 0 NOT NULL,
    timeouts integer DEFAULT 0 NOT NULL,
    slow integer DEFAULT 0 NOT NULL,
    total_ms bigint DEFAULT 0 NOT NULL,
    CONSTRAINT source_load_minute_kind_check CHECK ((kind = ANY (ARRAY['read'::text, 'write'::text])))
);

CREATE TABLE sources (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    name text NOT NULL,
    engine source_engine NOT NULL,
    host text NOT NULL,
    port integer NOT NULL,
    database text NOT NULL,
    username text NOT NULL,
    password_ciphertext bytea NOT NULL,
    password_nonce bytea NOT NULL,
    password_changed_at timestamp with time zone DEFAULT now() NOT NULL,
    tls_ca text,
    connection_limit integer DEFAULT 5 NOT NULL,
    query_timeout_ms integer DEFAULT 15000 NOT NULL,
    server_version text,
    checked_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    time_zone text DEFAULT 'UTC'::text NOT NULL,
    side_schema text,
    replica_host text,
    replica_port integer,
    replica_database text,
    replica_username text,
    replica_password_ciphertext bytea,
    replica_password_nonce bytea,
    replica_checked_at timestamp with time zone,
    replica_server_version text,
    content_secret text DEFAULT replace((gen_random_uuid())::text, '-'::text, ''::text) NOT NULL,
    CONSTRAINT sources_connection_limit_check CHECK (((connection_limit >= 1) AND (connection_limit <= 50))),
    CONSTRAINT sources_content_secret_check CHECK ((content_secret ~ '^[0-9a-f]{32}$'::text)),
    CONSTRAINT sources_port_check CHECK (((port >= 1) AND (port <= 65535))),
    CONSTRAINT sources_query_timeout_ms_check CHECK (((query_timeout_ms >= 1000) AND (query_timeout_ms <= 300000))),
    CONSTRAINT sources_replica_port_check CHECK (((replica_port IS NULL) OR ((replica_port >= 1) AND (replica_port <= 65535))))
);

CREATE TABLE sso_identities (
    provider text NOT NULL,
    issuer text NOT NULL,
    subject text NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT sso_identities_issuer_check CHECK (((length(issuer) >= 1) AND (length(issuer) <= 1024))),
    CONSTRAINT sso_identities_provider_check CHECK ((provider = ANY (ARRAY['oidc'::text, 'saml'::text]))),
    CONSTRAINT sso_identities_subject_check CHECK (((length(subject) >= 1) AND (length(subject) <= 1024)))
);

CREATE TABLE staged_uploads (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    user_id uuid NOT NULL,
    kind text NOT NULL,
    filename text NOT NULL,
    file_key text NOT NULL,
    size integer NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    meta jsonb,
    CONSTRAINT staged_uploads_kind_check CHECK ((kind = ANY (ARRAY['import'::text, 'snapshot'::text, 'workbook'::text])))
);

CREATE TABLE status_circuits (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    table_id uuid,
    key text NOT NULL,
    name text NOT NULL,
    system boolean DEFAULT false NOT NULL,
    duplicated_from_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT status_circuits_template_or_table CHECK ((((table_id IS NULL) AND (system = true)) OR (table_id IS NOT NULL)))
);

CREATE TABLE status_states (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    circuit_id uuid NOT NULL,
    key text NOT NULL,
    label text NOT NULL,
    is_initial boolean DEFAULT false NOT NULL,
    row_writable boolean DEFAULT true NOT NULL,
    writable_fields text[],
    allow_delete boolean DEFAULT true NOT NULL,
    seal boolean DEFAULT false NOT NULL,
    "position" integer DEFAULT 0 NOT NULL
);

CREATE TABLE status_transition_grants (
    transition_id uuid NOT NULL,
    role_key text,
    made_role_id uuid,
    CONSTRAINT status_transition_grants_one_role CHECK (((role_key IS NULL) <> (made_role_id IS NULL))),
    CONSTRAINT status_transition_grants_role_key CHECK ((role_key = ANY (ARRAY['owner'::text, 'editor'::text, 'commenter'::text, 'viewer'::text, 'contributor'::text, 'validator'::text, 'reader'::text])))
);

CREATE TABLE status_transitions (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    circuit_id uuid NOT NULL,
    from_state_id uuid NOT NULL,
    to_state_id uuid NOT NULL,
    key text NOT NULL,
    label text NOT NULL,
    require_reason boolean DEFAULT false NOT NULL,
    require_fields text[] DEFAULT '{}'::text[] NOT NULL,
    signature text DEFAULT 'none'::text NOT NULL,
    four_eyes boolean DEFAULT false NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    CONSTRAINT status_transitions_signature_check CHECK ((signature = ANY (ARRAY['none'::text, 'password'::text, 'step_up'::text])))
);

CREATE TABLE table_folders (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    base_id uuid NOT NULL,
    name text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE SEQUENCE tableurdb_row_position
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE totp_secrets (
    user_id uuid NOT NULL,
    ciphertext bytea NOT NULL,
    nonce bytea NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    confirmed_at timestamp with time zone,
    last_step integer
);

CREATE TABLE trail_shipping (
    id boolean DEFAULT true NOT NULL,
    shipped_order bigint NOT NULL,
    batch bigint DEFAULT 0 NOT NULL,
    digest text,
    horizon_order bigint,
    horizon_xact xid8,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    shipped_at timestamp with time zone,
    failed_at timestamp with time zone,
    early_at timestamp with time zone,
    early_id uuid,
    early_done boolean DEFAULT false NOT NULL,
    CONSTRAINT trail_shipping_id_check CHECK (id)
);

CREATE TABLE usage_daily (
    day date NOT NULL,
    accounts_active_30d integer NOT NULL,
    bases_active_30d integer NOT NULL,
    accounts_total integer NOT NULL,
    bases_total integer NOT NULL
);

CREATE TABLE users (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    email text NOT NULL,
    display_name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    disabled_at timestamp with time zone,
    scim_external_id text,
    scim_user_name text,
    deprovisioned_at timestamp with time zone,
    failed_sign_ins integer DEFAULT 0 NOT NULL,
    locked_at timestamp with time zone,
    active_at timestamp with time zone DEFAULT now() NOT NULL,
    inactivity_warned_at timestamp with time zone,
    disabled_reason text,
    last_sign_in_at timestamp with time zone,
    scim_given_name text,
    scim_family_name text,
    locale text,
    CONSTRAINT users_disabled_reason_check CHECK ((disabled_reason = ANY (ARRAY['admin'::text, 'inactive'::text]))),
    CONSTRAINT users_failed_sign_ins_check CHECK ((failed_sign_ins >= 0)),
    CONSTRAINT users_locale CHECK ((locale ~ '^[a-z]{2}$'::text))
);

CREATE TABLE views (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    table_id uuid NOT NULL,
    name text NOT NULL,
    view_type view_type NOT NULL,
    config jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    owner_id uuid,
    locked boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE TABLE webauthn_challenges (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    user_id uuid,
    challenge text NOT NULL,
    kind webauthn_ceremony NOT NULL,
    expires_at timestamp with time zone NOT NULL
);

CREATE TABLE webauthn_credentials (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    user_id uuid NOT NULL,
    credential_id text NOT NULL,
    public_key bytea NOT NULL,
    counter integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE webhooks (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    table_id uuid NOT NULL,
    kind webhook_kind NOT NULL,
    target text NOT NULL,
    secret_ciphertext bytea NOT NULL,
    secret_nonce bytea NOT NULL,
    events jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    name text DEFAULT ''::text NOT NULL,
    created_by uuid,
    filter jsonb,
    watch_columns jsonb,
    headers_ciphertext bytea,
    headers_nonce bytea,
    include_values boolean DEFAULT false NOT NULL,
    active boolean DEFAULT true NOT NULL,
    failure_count integer DEFAULT 0 NOT NULL,
    disabled_reason text
);

CREATE TABLE workspace_members (
    workspace_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workspace_members_role CHECK ((role = ANY (ARRAY['owner'::text, 'member'::text])))
);

CREATE TABLE workspaces (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text,
    description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    CONSTRAINT workspaces_description CHECK (((description IS NULL) OR (char_length(description) <= 2000))),
    CONSTRAINT workspaces_name CHECK (((name IS NULL) OR ((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 80))))
);

ALTER TABLE ONLY audit_events ALTER COLUMN write_order SET DEFAULT nextval('audit_events_write_order_seq'::regclass);

-- Keys and rules ----------------------------------------------------------

ALTER TABLE ONLY access_review_lines
    ADD CONSTRAINT access_review_lines_pkey PRIMARY KEY (id);

ALTER TABLE ONLY access_reviews
    ADD CONSTRAINT access_reviews_pkey PRIMARY KEY (id);

ALTER TABLE ONLY account_attributes
    ADD CONSTRAINT account_attributes_pkey PRIMARY KEY (user_id, key);

ALTER TABLE ONLY alert_optouts
    ADD CONSTRAINT alert_optouts_pkey PRIMARY KEY (user_id, kind);

ALTER TABLE ONLY attachments
    ADD CONSTRAINT attachments_pkey PRIMARY KEY (key);

ALTER TABLE ONLY attributions
    ADD CONSTRAINT attributions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY audit_events
    ADD CONSTRAINT audit_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY auth_events
    ADD CONSTRAINT auth_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY automation_matches
    ADD CONSTRAINT automation_matches_automation_id_row_id_pk PRIMARY KEY (automation_id, row_id);

ALTER TABLE ONLY automation_run_pace
    ADD CONSTRAINT automation_run_pace_pkey PRIMARY KEY (automation_id);

ALTER TABLE ONLY automation_runs
    ADD CONSTRAINT automation_runs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY automations
    ADD CONSTRAINT automations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY backup_codes
    ADD CONSTRAINT backup_codes_code_hash_unique UNIQUE (code_hash);

ALTER TABLE ONLY backup_codes
    ADD CONSTRAINT backup_codes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY backup_runs
    ADD CONSTRAINT backup_runs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY backup_service
    ADD CONSTRAINT backup_service_pkey PRIMARY KEY (id);

ALTER TABLE ONLY bases
    ADD CONSTRAINT bases_pkey PRIMARY KEY (id);

ALTER TABLE ONLY comments
    ADD CONSTRAINT comments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY dashboard_widgets
    ADD CONSTRAINT dashboard_widgets_pkey PRIMARY KEY (id);

ALTER TABLE ONLY dashboards
    ADD CONSTRAINT dashboards_pkey PRIMARY KEY (id);

ALTER TABLE ONLY data_columns
    ADD CONSTRAINT data_columns_pkey PRIMARY KEY (id);

ALTER TABLE ONLY data_tables
    ADD CONSTRAINT data_tables_pkey PRIMARY KEY (id);

ALTER TABLE ONLY delegated_accesses
    ADD CONSTRAINT delegated_accesses_pkey PRIMARY KEY (id);

ALTER TABLE ONLY delegated_accesses
    ADD CONSTRAINT delegated_accesses_secret_hash_unique UNIQUE (secret_hash);

ALTER TABLE ONLY deliveries
    ADD CONSTRAINT deliveries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY email_factors
    ADD CONSTRAINT email_factors_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY email_otp_codes
    ADD CONSTRAINT email_otp_codes_pkey PRIMARY KEY (user_id, purpose);

ALTER TABLE ONLY emergency_access
    ADD CONSTRAINT emergency_access_pkey PRIMARY KEY (id);

ALTER TABLE ONLY ephemeral_locks
    ADD CONSTRAINT ephemeral_locks_pkey PRIMARY KEY (key);

ALTER TABLE ONLY external_enrichment_values
    ADD CONSTRAINT external_enrichment_values_pkey PRIMARY KEY (table_id, row_id);

ALTER TABLE ONLY external_status_events
    ADD CONSTRAINT external_status_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY external_statuses
    ADD CONSTRAINT external_statuses_pkey PRIMARY KEY (table_id, row_id);

ALTER TABLE ONLY external_syncs
    ADD CONSTRAINT external_syncs_pkey PRIMARY KEY (table_id);

ALTER TABLE ONLY external_watches
    ADD CONSTRAINT external_watches_pkey PRIMARY KEY (table_id);

ALTER TABLE ONLY external_write_steps
    ADD CONSTRAINT external_write_steps_pkey PRIMARY KEY (write_id, step);

ALTER TABLE ONLY external_writes
    ADD CONSTRAINT external_writes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY group_members
    ADD CONSTRAINT group_members_pkey PRIMARY KEY (group_id, user_id);

ALTER TABLE ONLY groups
    ADD CONSTRAINT groups_external_id_key UNIQUE (external_id);

ALTER TABLE ONLY groups
    ADD CONSTRAINT groups_pkey PRIMARY KEY (id);

ALTER TABLE ONLY installation_tokens
    ADD CONSTRAINT installation_tokens_pkey PRIMARY KEY (id);

ALTER TABLE ONLY installation_tokens
    ADD CONSTRAINT installation_tokens_token_hash_unique UNIQUE (token_hash);

ALTER TABLE ONLY instance_alerts
    ADD CONSTRAINT instance_alerts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY instance_integrations
    ADD CONSTRAINT instance_integrations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY instance_logo
    ADD CONSTRAINT instance_logo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY instance_oidc
    ADD CONSTRAINT instance_oidc_pkey PRIMARY KEY (id);

ALTER TABLE ONLY instance_saml
    ADD CONSTRAINT instance_saml_pkey PRIMARY KEY (id);

ALTER TABLE ONLY instance_settings
    ADD CONSTRAINT instance_settings_pkey PRIMARY KEY (key);

ALTER TABLE ONLY instance_siem
    ADD CONSTRAINT instance_siem_pkey PRIMARY KEY (id);

ALTER TABLE ONLY instance_smtp
    ADD CONSTRAINT instance_smtp_pkey PRIMARY KEY (id);

ALTER TABLE ONLY instance_syslog
    ADD CONSTRAINT instance_syslog_pkey PRIMARY KEY (id);

ALTER TABLE ONLY integration_schedules
    ADD CONSTRAINT integration_schedules_pkey PRIMARY KEY (integration_id, schedule);

ALTER TABLE ONLY invitations
    ADD CONSTRAINT invitations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY jobs
    ADD CONSTRAINT jobs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY live_sockets
    ADD CONSTRAINT live_sockets_pkey PRIMARY KEY (process_id, user_id);

ALTER TABLE ONLY login_challenges
    ADD CONSTRAINT login_challenges_pkey PRIMARY KEY (id);

ALTER TABLE ONLY login_challenges
    ADD CONSTRAINT login_challenges_token_hash_unique UNIQUE (token_hash);

ALTER TABLE ONLY made_roles
    ADD CONSTRAINT made_roles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY notification_defaults
    ADD CONSTRAINT notification_defaults_pkey PRIMARY KEY (event);

ALTER TABLE ONLY notification_digest_items
    ADD CONSTRAINT notification_digest_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY notification_mutes
    ADD CONSTRAINT notification_mutes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY notification_preferences
    ADD CONSTRAINT notification_preferences_pkey PRIMARY KEY (user_id, event);

ALTER TABLE ONLY notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);

ALTER TABLE ONLY oauth_authorization_codes
    ADD CONSTRAINT oauth_authorization_codes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY oauth_clients
    ADD CONSTRAINT oauth_clients_pkey PRIMARY KEY (id);

ALTER TABLE ONLY oauth_refresh_tokens
    ADD CONSTRAINT oauth_refresh_tokens_pkey PRIMARY KEY (id);

ALTER TABLE ONLY oauth_states
    ADD CONSTRAINT oauth_states_pkey PRIMARY KEY (id);

ALTER TABLE ONLY oauth_states
    ADD CONSTRAINT oauth_states_state_hash_unique UNIQUE (state_hash);

ALTER TABLE ONLY password_hashes
    ADD CONSTRAINT password_hashes_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY password_resets
    ADD CONSTRAINT password_resets_pkey PRIMARY KEY (id);

ALTER TABLE ONLY password_resets
    ADD CONSTRAINT password_resets_token_hash_key UNIQUE (token_hash);

ALTER TABLE ONLY person_attributes
    ADD CONSTRAINT person_attributes_pkey PRIMARY KEY (key);

ALTER TABLE ONLY pins
    ADD CONSTRAINT pins_pkey PRIMARY KEY (id);

ALTER TABLE ONLY rate_windows
    ADD CONSTRAINT rate_windows_pkey PRIMARY KEY (key, window_start);

ALTER TABLE ONLY recent_tables
    ADD CONSTRAINT recent_tables_pkey PRIMARY KEY (user_id, table_id);

ALTER TABLE ONLY relations
    ADD CONSTRAINT relations_from_column_id_unique UNIQUE (from_column_id);

ALTER TABLE ONLY relations
    ADD CONSTRAINT relations_junction_name_unique UNIQUE (junction_name);

ALTER TABLE ONLY relations
    ADD CONSTRAINT relations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY relaxations
    ADD CONSTRAINT relaxations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY release_status
    ADD CONSTRAINT release_status_pkey PRIMARY KEY (id);

ALTER TABLE ONLY restore_points
    ADD CONSTRAINT restore_points_file_key_key UNIQUE (file_key);

ALTER TABLE ONLY restore_points
    ADD CONSTRAINT restore_points_pkey PRIMARY KEY (id);

ALTER TABLE ONLY role_end_notices
    ADD CONSTRAINT role_end_notices_pkey PRIMARY KEY (attribution_id);

ALTER TABLE ONLY row_signatures
    ADD CONSTRAINT row_signatures_pkey PRIMARY KEY (id);

ALTER TABLE ONLY sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY sessions
    ADD CONSTRAINT sessions_token_hash_unique UNIQUE (token_hash);

ALTER TABLE ONLY sign_in_failures
    ADD CONSTRAINT sign_in_failures_pkey PRIMARY KEY (address_digest);

ALTER TABLE ONLY sign_in_feeds
    ADD CONSTRAINT sign_in_feeds_pkey PRIMARY KEY (collector);

ALTER TABLE ONLY signup_requests
    ADD CONSTRAINT signup_requests_pkey PRIMARY KEY (id);

ALTER TABLE ONLY signup_requests
    ADD CONSTRAINT signup_requests_token_hash_key UNIQUE (token_hash);

ALTER TABLE ONLY source_load_minute
    ADD CONSTRAINT source_load_minute_pkey PRIMARY KEY (source_id, minute, kind);

ALTER TABLE ONLY sources
    ADD CONSTRAINT sources_pkey PRIMARY KEY (id);

ALTER TABLE ONLY sso_identities
    ADD CONSTRAINT sso_identities_one_per_account UNIQUE (provider, issuer, user_id);

ALTER TABLE ONLY sso_identities
    ADD CONSTRAINT sso_identities_pkey PRIMARY KEY (provider, issuer, subject);

ALTER TABLE ONLY staged_uploads
    ADD CONSTRAINT staged_uploads_file_key_key UNIQUE (file_key);

ALTER TABLE ONLY staged_uploads
    ADD CONSTRAINT staged_uploads_pkey PRIMARY KEY (id);

ALTER TABLE ONLY status_circuits
    ADD CONSTRAINT status_circuits_pkey PRIMARY KEY (id);

ALTER TABLE ONLY status_circuits
    ADD CONSTRAINT status_circuits_table_id_key UNIQUE (table_id);

ALTER TABLE ONLY status_states
    ADD CONSTRAINT status_states_circuit_id_key_key UNIQUE (circuit_id, key);

ALTER TABLE ONLY status_states
    ADD CONSTRAINT status_states_pkey PRIMARY KEY (id);

ALTER TABLE ONLY status_transitions
    ADD CONSTRAINT status_transitions_circuit_id_from_state_id_key_key UNIQUE (circuit_id, from_state_id, key);

ALTER TABLE ONLY status_transitions
    ADD CONSTRAINT status_transitions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY table_folders
    ADD CONSTRAINT table_folders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY totp_secrets
    ADD CONSTRAINT totp_secrets_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY trail_shipping
    ADD CONSTRAINT trail_shipping_pkey PRIMARY KEY (id);

ALTER TABLE ONLY usage_daily
    ADD CONSTRAINT usage_daily_pkey PRIMARY KEY (day);

ALTER TABLE ONLY users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);

ALTER TABLE ONLY users
    ADD CONSTRAINT users_scim_external_id_key UNIQUE (scim_external_id);

ALTER TABLE ONLY views
    ADD CONSTRAINT views_pkey PRIMARY KEY (id);

ALTER TABLE ONLY webauthn_challenges
    ADD CONSTRAINT webauthn_challenges_challenge_unique UNIQUE (challenge);

ALTER TABLE ONLY webauthn_challenges
    ADD CONSTRAINT webauthn_challenges_pkey PRIMARY KEY (id);

ALTER TABLE ONLY webauthn_credentials
    ADD CONSTRAINT webauthn_credentials_credential_id_unique UNIQUE (credential_id);

ALTER TABLE ONLY webauthn_credentials
    ADD CONSTRAINT webauthn_credentials_pkey PRIMARY KEY (id);

ALTER TABLE ONLY webhooks
    ADD CONSTRAINT webhooks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY workspace_members
    ADD CONSTRAINT workspace_members_pkey PRIMARY KEY (workspace_id, user_id);

ALTER TABLE ONLY workspaces
    ADD CONSTRAINT workspaces_pkey PRIMARY KEY (id);

-- Indexes -----------------------------------------------------------------

CREATE INDEX access_review_lines_answered_by ON access_review_lines USING btree (answered_by) WHERE (answered_by IS NOT NULL);

CREATE INDEX access_review_lines_base ON access_review_lines USING btree (review_id, base_id, place);

CREATE INDEX access_review_lines_group ON access_review_lines USING btree (group_id) WHERE (group_id IS NOT NULL);

CREATE UNIQUE INDEX access_review_lines_place ON access_review_lines USING btree (review_id, place);

CREATE INDEX access_review_lines_user ON access_review_lines USING btree (user_id) WHERE (user_id IS NOT NULL);

CREATE INDEX access_reviews_closed_by ON access_reviews USING btree (closed_by) WHERE (closed_by IS NOT NULL);

CREATE INDEX access_reviews_open ON access_reviews USING btree (due_at) WHERE (closed_at IS NULL);

CREATE INDEX access_reviews_started_by ON access_reviews USING btree (started_by) WHERE (started_by IS NOT NULL);

CREATE INDEX account_attributes_key ON account_attributes USING btree (key);

CREATE INDEX account_attributes_updated_by ON account_attributes USING btree (updated_by) WHERE (updated_by IS NOT NULL);

CREATE INDEX attachments_created_by ON attachments USING btree (created_by);

CREATE INDEX attachments_held_by ON attachments USING btree (created_by) WHERE (released_at IS NULL);

CREATE INDEX attachments_released ON attachments USING btree (released_at) WHERE (released_at IS NOT NULL);

CREATE INDEX attachments_staged_share ON attachments USING btree (staged_share_id) WHERE (staged_share_id IS NOT NULL);

CREATE INDEX attachments_staged_until ON attachments USING btree (staged_until) WHERE (staged_until IS NOT NULL);

CREATE INDEX attachments_table ON attachments USING btree (table_id);

CREATE INDEX attachments_thumb_key_idx ON attachments USING btree (thumb_key) WHERE (thumb_key IS NOT NULL);

CREATE INDEX attributions_given_by ON attributions USING btree (given_by) WHERE (given_by IS NOT NULL);

CREATE INDEX attributions_group ON attributions USING btree (group_id) WHERE (group_id IS NOT NULL);

CREATE UNIQUE INDEX attributions_instance ON attributions USING btree (user_id, instance_role) WHERE (instance_role IS NOT NULL);

CREATE INDEX attributions_made_role ON attributions USING btree (made_role_id) WHERE (made_role_id IS NOT NULL);

CREATE UNIQUE INDEX attributions_of_group ON attributions USING btree (group_id, scope, scope_id) WHERE (group_id IS NOT NULL);

CREATE UNIQUE INDEX attributions_person ON attributions USING btree (user_id, scope, scope_id) WHERE (user_id IS NOT NULL);

CREATE INDEX attributions_scope_id ON attributions USING btree (scope_id);

CREATE INDEX attributions_user ON attributions USING btree (user_id);

CREATE INDEX attributions_view_ids ON attributions USING gin (view_ids) WHERE (view_ids IS NOT NULL);

CREATE INDEX audit_events_catalog_object_idx ON audit_events USING btree (catalog_table, COALESCE((new_value ->> 'id'::text), (old_value ->> 'id'::text)), occurred_at DESC) WHERE (action = 'catalog'::audit_action);

CREATE INDEX audit_events_early ON audit_events USING btree (occurred_at, id) WHERE (write_order IS NULL);

CREATE INDEX audit_events_impersonated_user ON audit_events USING btree (impersonated_user_id) WHERE (impersonated_user_id IS NOT NULL);

CREATE INDEX audit_events_recent_idx ON audit_events USING btree (occurred_at DESC);

CREATE INDEX audit_events_table_recent_idx ON audit_events USING btree (table_id, occurred_at DESC);

CREATE INDEX audit_events_table_record ON audit_events USING btree (table_id, record_id);

CREATE INDEX audit_events_user_recent_idx ON audit_events USING btree (user_id, occurred_at DESC);

CREATE INDEX audit_events_write_order ON audit_events USING btree (write_order) WHERE (write_order IS NOT NULL);

CREATE INDEX audit_events_xact_idx ON audit_events USING btree (xact_id) WHERE (xact_id IS NOT NULL);

CREATE INDEX auth_events_actor_idx ON auth_events USING btree (actor_id, occurred_at DESC) WHERE (actor_id IS NOT NULL);

CREATE INDEX auth_events_occurred_at ON auth_events USING btree (occurred_at DESC);

CREATE INDEX auth_events_user ON auth_events USING btree (user_id, occurred_at DESC) WHERE (user_id IS NOT NULL);

CREATE INDEX auth_events_write_order ON auth_events USING btree (write_order) WHERE (write_order IS NOT NULL);

CREATE INDEX automation_runs_automation_idx ON automation_runs USING btree (automation_id, started_at);

CREATE INDEX automation_runs_failed ON automation_runs USING btree (started_at) WHERE (status = 'failed'::automation_run_status);

CREATE INDEX automations_due_idx ON automations USING btree (next_run_at);

CREATE INDEX automations_table_idx ON automations USING btree (table_id);

CREATE INDEX backup_runs_asked_by ON backup_runs USING btree (asked_by) WHERE (asked_by IS NOT NULL);

CREATE INDEX backup_runs_finished_at ON backup_runs USING btree (finished_at DESC);

CREATE INDEX backup_service_asked_by ON backup_service USING btree (asked_by) WHERE (asked_by IS NOT NULL);

CREATE INDEX bases_workspace ON bases USING btree (workspace_id);

CREATE INDEX comments_author_idx ON comments USING btree (author_id, created_at DESC);

CREATE INDEX comments_table_row ON comments USING btree (table_id, row_id);

CREATE INDEX dashboard_widgets_dashboard ON dashboard_widgets USING btree (dashboard_id);

CREATE INDEX dashboards_base ON dashboards USING btree (base_id);

CREATE UNIQUE INDEX dashboards_base_name ON dashboards USING btree (base_id, name);

CREATE UNIQUE INDEX data_columns_table_name ON data_columns USING btree (table_id, name);

CREATE UNIQUE INDEX data_columns_table_physical ON data_columns USING btree (table_id, physical_name);

CREATE UNIQUE INDEX data_columns_table_primary ON data_columns USING btree (table_id) WHERE is_primary;

CREATE UNIQUE INDEX data_tables_base_name ON data_tables USING btree (base_id, name) WHERE (deleted_at IS NULL);

CREATE UNIQUE INDEX data_tables_external_once ON data_tables USING btree (base_id, source_id, external_schema, external_name) WHERE ((source_id IS NOT NULL) AND (deleted_at IS NULL));

CREATE INDEX data_tables_folder_live ON data_tables USING btree (folder_id) WHERE ((folder_id IS NOT NULL) AND (deleted_at IS NULL));

CREATE UNIQUE INDEX data_tables_physical ON data_tables USING btree (physical_name);

CREATE INDEX delegated_accesses_author ON delegated_accesses USING btree (author_id);

CREATE INDEX delegated_accesses_base ON delegated_accesses USING btree (base_id) WHERE (base_id IS NOT NULL);

CREATE INDEX delegated_accesses_client ON delegated_accesses USING btree (client_id) WHERE (client_id IS NOT NULL);

CREATE UNIQUE INDEX delegated_accesses_feed_of ON delegated_accesses USING btree (view_id, author_id) WHERE ((kind = 'feed'::text) AND (revoked_at IS NULL));

CREATE UNIQUE INDEX delegated_accesses_hook_of ON delegated_accesses USING btree (automation_id) WHERE ((kind = 'inbound_hook'::text) AND (revoked_at IS NULL));

CREATE INDEX delegated_accesses_kind ON delegated_accesses USING btree (kind);

CREATE INDEX delegated_accesses_view ON delegated_accesses USING btree (view_id) WHERE (view_id IS NOT NULL);

CREATE INDEX deliveries_created ON deliveries USING btree (created_at);

CREATE UNIQUE INDEX deliveries_event_once ON deliveries USING btree (integration_id, event_id) WHERE (integration_id IS NOT NULL);

CREATE INDEX deliveries_failed ON deliveries USING btree (created_at DESC) WHERE (status = 'failed'::text);

CREATE INDEX deliveries_integration ON deliveries USING btree (integration_id, created_at DESC) WHERE (integration_id IS NOT NULL);

CREATE INDEX deliveries_pending ON deliveries USING btree (next_attempt_at) WHERE (status = 'pending'::text);

CREATE INDEX deliveries_webhook ON deliveries USING btree (webhook_id, created_at DESC) WHERE (webhook_id IS NOT NULL);

CREATE INDEX emergency_access_base ON emergency_access USING btree (base_id);

CREATE INDEX emergency_access_open ON emergency_access USING btree (user_id, expires_at) WHERE (ended_at IS NULL);

CREATE INDEX ephemeral_locks_expires_idx ON ephemeral_locks USING btree (expires_at);

CREATE INDEX external_enrichment_values_gin ON external_enrichment_values USING gin ("values");

CREATE INDEX external_status_events_early ON external_status_events USING btree (at, id) WHERE (write_order IS NULL);

CREATE INDEX external_status_events_table_recent_idx ON external_status_events USING btree (table_id, at DESC) WHERE (user_id IS NOT NULL);

CREATE INDEX external_status_events_table_row ON external_status_events USING btree (table_id, row_id);

CREATE INDEX external_status_events_user ON external_status_events USING btree (user_id);

CREATE INDEX external_status_events_write_order ON external_status_events USING btree (write_order) WHERE (write_order IS NOT NULL);

CREATE INDEX external_statuses_check ON external_statuses USING btree (checked_at NULLS FIRST) WHERE (fingerprint IS NOT NULL);

CREATE INDEX external_write_steps_early ON external_write_steps USING btree (at, id) WHERE (write_order IS NULL);

CREATE UNIQUE INDEX external_write_steps_id ON external_write_steps USING btree (id);

CREATE INDEX external_write_steps_write_order ON external_write_steps USING btree (write_order) WHERE (write_order IS NOT NULL);

CREATE INDEX external_writes_early ON external_writes USING btree (requested_at, id) WHERE (write_order IS NULL);

CREATE INDEX external_writes_requested_at ON external_writes USING btree (requested_at);

CREATE INDEX external_writes_restores ON external_writes USING btree (restores) WHERE (restores IS NOT NULL);

CREATE INDEX external_writes_table_recent_idx ON external_writes USING btree (table_id, requested_at DESC);

CREATE INDEX external_writes_table_row ON external_writes USING btree (table_id, row_id);

CREATE INDEX external_writes_user ON external_writes USING btree (user_id);

CREATE INDEX external_writes_write_order ON external_writes USING btree (write_order) WHERE (write_order IS NOT NULL);

CREATE INDEX group_members_user ON group_members USING btree (user_id);

CREATE UNIQUE INDEX groups_display_name ON groups USING btree (lower(display_name)) WHERE (workspace_id IS NULL);

CREATE UNIQUE INDEX groups_team_name ON groups USING btree (workspace_id, lower(display_name)) WHERE (workspace_id IS NOT NULL);

CREATE INDEX groups_workspace ON groups USING btree (workspace_id) WHERE (workspace_id IS NOT NULL);

CREATE INDEX instance_alerts_closed_at ON instance_alerts USING btree (closed_at) WHERE (closed_at IS NOT NULL);

CREATE UNIQUE INDEX instance_alerts_open ON instance_alerts USING btree (kind, subject) WHERE (closed_at IS NULL);

CREATE INDEX instance_integrations_provider ON instance_integrations USING btree (provider);

CREATE UNIQUE INDEX instance_integrations_singleton ON instance_integrations USING btree (provider) WHERE (provider = ANY (ARRAY['metrics'::text, 'sentry'::text, 'otlp'::text]));

CREATE INDEX instance_integrations_updated_by ON instance_integrations USING btree (updated_by);

CREATE INDEX integration_schedules_schedule ON integration_schedules USING btree (schedule);

CREATE INDEX invitations_made_role ON invitations USING btree (made_role_id) WHERE (made_role_id IS NOT NULL);

CREATE UNIQUE INDEX invitations_token ON invitations USING btree (token_hash);

CREATE INDEX jobs_status_idx ON jobs USING btree (status, created_at);

CREATE INDEX jobs_user_idx ON jobs USING btree (user_id, created_at);

CREATE INDEX live_sockets_user ON live_sockets USING btree (user_id);

CREATE UNIQUE INDEX made_roles_name ON made_roles USING btree (lower(name));

CREATE INDEX notification_digest_due ON notification_digest_items USING btree (period, user_id, created_at);

CREATE UNIQUE INDEX notification_mutes_base ON notification_mutes USING btree (user_id, base_id) WHERE (table_id IS NULL);

CREATE UNIQUE INDEX notification_mutes_table ON notification_mutes USING btree (user_id, table_id) WHERE (table_id IS NOT NULL);

CREATE INDEX notification_mutes_user ON notification_mutes USING btree (user_id);

CREATE INDEX notifications_user_idx ON notifications USING btree (user_id, created_at);

CREATE INDEX oauth_authorization_codes_access ON oauth_authorization_codes USING btree (access_id) WHERE (access_id IS NOT NULL);

CREATE UNIQUE INDEX oauth_authorization_codes_hash ON oauth_authorization_codes USING btree (code_hash);

CREATE UNIQUE INDEX oauth_clients_client_id ON oauth_clients USING btree (client_id);

CREATE INDEX oauth_refresh_tokens_access ON oauth_refresh_tokens USING btree (access_id);

CREATE UNIQUE INDEX oauth_refresh_tokens_hash ON oauth_refresh_tokens USING btree (token_hash);

CREATE INDEX password_resets_user ON password_resets USING btree (user_id);

CREATE INDEX person_attributes_created_by ON person_attributes USING btree (created_by) WHERE (created_by IS NOT NULL);

CREATE UNIQUE INDEX person_attributes_label_once ON person_attributes USING btree (lower(label));

CREATE UNIQUE INDEX person_attributes_scim_once ON person_attributes USING btree (scim_field) WHERE (scim_field IS NOT NULL);

CREATE UNIQUE INDEX pins_user_base ON pins USING btree (user_id, base_id) WHERE (base_id IS NOT NULL);

CREATE UNIQUE INDEX pins_user_table ON pins USING btree (user_id, table_id) WHERE (table_id IS NOT NULL);

CREATE INDEX recent_tables_user_opened ON recent_tables USING btree (user_id, opened_at DESC);

CREATE INDEX relaxations_enabled_by ON relaxations USING btree (enabled_by) WHERE (enabled_by IS NOT NULL);

CREATE UNIQUE INDEX relaxations_once ON relaxations USING btree (key, source_id) NULLS NOT DISTINCT;

CREATE INDEX relaxations_source ON relaxations USING btree (source_id) WHERE (source_id IS NOT NULL);

CREATE INDEX restore_points_base_created_ix ON restore_points USING btree (base_id, created_at DESC);

CREATE INDEX restore_points_expires_ix ON restore_points USING btree (expires_at);

CREATE INDEX row_signatures_early ON row_signatures USING btree (signed_at, id) WHERE (write_order IS NULL);

CREATE INDEX row_signatures_signed_at ON row_signatures USING btree (signed_at DESC NULLS LAST);

CREATE INDEX row_signatures_table_record ON row_signatures USING btree (table_id, record_id);

CREATE INDEX row_signatures_user ON row_signatures USING btree (user_id);

CREATE INDEX row_signatures_write_order ON row_signatures USING btree (write_order) WHERE (write_order IS NOT NULL);

CREATE INDEX sessions_impersonated_user ON sessions USING btree (impersonated_user_id) WHERE (impersonated_user_id IS NOT NULL);

CREATE INDEX sessions_sign_on_sid ON sessions USING btree (sign_on_sid) WHERE (sign_on_sid IS NOT NULL);

CREATE INDEX sign_in_failures_updated ON sign_in_failures USING btree (updated_at);

CREATE INDEX signup_requests_email_idx ON signup_requests USING btree (email);

CREATE INDEX source_load_minute_minute ON source_load_minute USING btree (minute DESC);

CREATE UNIQUE INDEX sources_name ON sources USING btree (lower(name));

CREATE INDEX staged_uploads_expires_idx ON staged_uploads USING btree (expires_at);

CREATE UNIQUE INDEX status_circuits_template_key ON status_circuits USING btree (key) WHERE (table_id IS NULL);

CREATE UNIQUE INDEX status_states_one_initial ON status_states USING btree (circuit_id) WHERE is_initial;

CREATE UNIQUE INDEX status_transition_grants_made_role ON status_transition_grants USING btree (transition_id, made_role_id) WHERE (made_role_id IS NOT NULL);

CREATE INDEX status_transition_grants_made_role_id ON status_transition_grants USING btree (made_role_id) WHERE (made_role_id IS NOT NULL);

CREATE UNIQUE INDEX status_transition_grants_role ON status_transition_grants USING btree (transition_id, role_key) WHERE (role_key IS NOT NULL);

CREATE UNIQUE INDEX table_folders_base_name_live ON table_folders USING btree (base_id, name) WHERE (deleted_at IS NULL);

CREATE INDEX users_email ON users USING btree (email);

CREATE UNIQUE INDEX users_email_lower ON users USING btree (lower(email));

CREATE UNIQUE INDEX users_scim_user_name ON users USING btree (lower(scim_user_name));

CREATE INDEX views_table ON views USING btree (table_id);

CREATE INDEX webhooks_table_idx ON webhooks USING btree (table_id);

CREATE INDEX workspace_members_user ON workspace_members USING btree (user_id);

CREATE INDEX workspaces_created_by ON workspaces USING btree (created_by) WHERE (created_by IS NOT NULL);

-- Triggers ----------------------------------------------------------------

CREATE TRIGGER account_attributes_rights_changed AFTER INSERT OR DELETE OR UPDATE OR TRUNCATE ON account_attributes FOR EACH STATEMENT EXECUTE FUNCTION tableurdb_rights_changed();

CREATE TRIGGER attributions_rights_changed AFTER INSERT OR DELETE OR UPDATE OR TRUNCATE ON attributions FOR EACH STATEMENT EXECUTE FUNCTION tableurdb_rights_changed();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE OR UPDATE ON account_attributes FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE OR UPDATE ON attributions FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE ON automations FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE ON bases FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE ON dashboard_widgets FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE ON dashboards FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE OR UPDATE ON data_columns FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE OR UPDATE ON data_tables FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE ON delegated_accesses FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE ON external_syncs FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE ON external_watches FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE ON group_members FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE OR UPDATE ON groups FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE ON invitations FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE OR UPDATE ON made_roles FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE OR UPDATE ON person_attributes FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE OR UPDATE ON relations FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE ON relaxations FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE OR UPDATE ON restore_points FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE ON sources FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE ON table_folders FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT ON views FOR EACH ROW WHEN ((new.owner_id IS NULL)) EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE ON webhooks FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE OR UPDATE ON workspace_members FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog AFTER INSERT OR DELETE OR UPDATE ON workspaces FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_end AFTER UPDATE OF ends_at ON delegated_accesses FOR EACH ROW WHEN ((new.kind <> 'application'::text)) EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_gone AFTER DELETE ON views FOR EACH ROW WHEN ((old.owner_id IS NULL)) EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_secret AFTER UPDATE OF secret_hash ON delegated_accesses FOR EACH ROW WHEN ((new.kind = ANY (ARRAY['feed'::text, 'inbound_hook'::text]))) EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_settings AFTER UPDATE OF name, enabled, trigger, actions, created_by, secrets ON automations FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_settings AFTER UPDATE OF name, description, deleted_at ON bases FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_settings AFTER UPDATE OF kind, title, config ON dashboard_widgets FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_settings AFTER UPDATE OF name, description ON dashboards FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_settings AFTER UPDATE OF name, permissions, base_ids, revoked_at, allow_copy, embed_origins, password_hash ON delegated_accesses FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_settings AFTER UPDATE OF interval_minutes, sync_mode, change_column, full_every ON external_syncs FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_settings AFTER UPDATE OF method, column_name, interval_seconds ON external_watches FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_settings AFTER UPDATE OF accepted_at, expires_at, role, token_hash ON invitations FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_settings AFTER UPDATE OF name, engine, host, port, database, username, password_changed_at, tls_ca, connection_limit, query_timeout_ms, time_zone, side_schema, replica_host, replica_port, replica_database, replica_username ON sources FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_settings AFTER UPDATE OF name, deleted_at ON table_folders FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_settings AFTER UPDATE OF name, config, locked, owner_id, deleted_at ON views FOR EACH ROW WHEN (((new.owner_id IS NULL) OR (old.owner_id IS NULL))) EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog_settings AFTER UPDATE OF active, events, name, filter, watch_columns, include_values, target, kind, created_by, disabled_reason ON webhooks FOR EACH ROW EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_events_note_acting BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION audit_events_note_acting();

CREATE TRIGGER auth_events_append_only BEFORE DELETE OR UPDATE ON auth_events FOR EACH ROW EXECUTE FUNCTION auth_events_guard();

CREATE TRIGGER emergency_access_rights_changed AFTER INSERT OR DELETE OR UPDATE OR TRUNCATE ON emergency_access FOR EACH STATEMENT EXECUTE FUNCTION tableurdb_rights_changed();

CREATE TRIGGER enforce_audit_immutability BEFORE DELETE OR UPDATE ON audit_events FOR EACH ROW EXECUTE FUNCTION prevent_audit_tampering();

CREATE TRIGGER enforce_external_status_event_immutability BEFORE DELETE OR UPDATE ON external_status_events FOR EACH ROW EXECUTE FUNCTION prevent_audit_tampering();

CREATE TRIGGER enforce_external_write_immutability BEFORE DELETE OR UPDATE ON external_writes FOR EACH ROW EXECUTE FUNCTION prevent_audit_tampering();

CREATE TRIGGER enforce_external_write_step_immutability BEFORE DELETE OR UPDATE ON external_write_steps FOR EACH ROW EXECUTE FUNCTION prevent_audit_tampering();

CREATE TRIGGER enforce_signature_immutability BEFORE DELETE OR UPDATE ON row_signatures FOR EACH ROW EXECUTE FUNCTION prevent_audit_tampering();

CREATE TRIGGER group_members_rights_changed AFTER INSERT OR DELETE OR UPDATE OR TRUNCATE ON group_members FOR EACH STATEMENT EXECUTE FUNCTION tableurdb_rights_changed();

CREATE TRIGGER groups_rights_changed AFTER DELETE OR TRUNCATE ON groups FOR EACH STATEMENT EXECUTE FUNCTION tableurdb_rights_changed();

CREATE TRIGGER made_roles_rights_changed AFTER DELETE OR UPDATE OR TRUNCATE ON made_roles FOR EACH STATEMENT EXECUTE FUNCTION tableurdb_rights_changed();

CREATE TRIGGER person_attributes_rights_changed AFTER DELETE OR TRUNCATE ON person_attributes FOR EACH STATEMENT EXECUTE FUNCTION tableurdb_rights_changed();

CREATE TRIGGER tableurdb_acting_gives_no_role BEFORE INSERT OR UPDATE ON attributions FOR EACH ROW EXECUTE FUNCTION tableurdb_acting_gives_no_role();

CREATE TRIGGER tableurdb_acting_invites_no_author BEFORE INSERT ON invitations FOR EACH ROW EXECUTE FUNCTION tableurdb_acting_invites_no_author();

CREATE TRIGGER tableurdb_data_table_circuit AFTER INSERT ON data_tables FOR EACH ROW EXECUTE FUNCTION tableurdb_data_table_circuit();

CREATE CONSTRAINT TRIGGER tableurdb_hold_seals_delete AFTER DELETE ON external_statuses DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((old.fingerprint IS NOT NULL)) EXECUTE FUNCTION tableurdb_hold_seals();

CREATE CONSTRAINT TRIGGER tableurdb_hold_seals_update AFTER UPDATE ON external_statuses DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (((old.fingerprint IS NOT NULL) AND ((new.table_id IS DISTINCT FROM old.table_id) OR (new.row_id IS DISTINCT FROM old.row_id) OR (new.status IS DISTINCT FROM old.status) OR (new.sealed IS DISTINCT FROM old.sealed) OR (new.fingerprint IS DISTINCT FROM old.fingerprint) OR (new.sealed_at IS DISTINCT FROM old.sealed_at) OR (new.seal_format IS DISTINCT FROM old.seal_format)))) EXECUTE FUNCTION tableurdb_hold_seals();

CREATE TRIGGER tableurdb_keep_table_identity BEFORE DELETE OR UPDATE ON data_tables FOR EACH ROW EXECUTE FUNCTION tableurdb_keep_table_identity();

CREATE TRIGGER trail_take_order BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION trail_take_order();

CREATE TRIGGER trail_take_order BEFORE INSERT ON auth_events FOR EACH ROW EXECUTE FUNCTION trail_take_order();

CREATE TRIGGER trail_take_order BEFORE INSERT ON external_status_events FOR EACH ROW EXECUTE FUNCTION trail_take_order();

CREATE TRIGGER trail_take_order BEFORE INSERT ON external_write_steps FOR EACH ROW EXECUTE FUNCTION trail_take_order();

CREATE TRIGGER trail_take_order BEFORE INSERT ON external_writes FOR EACH ROW EXECUTE FUNCTION trail_take_order();

CREATE TRIGGER trail_take_order BEFORE INSERT ON row_signatures FOR EACH ROW EXECUTE FUNCTION trail_take_order();

CREATE TRIGGER users_rights_changed AFTER DELETE OR UPDATE OF disabled_at ON users FOR EACH STATEMENT EXECUTE FUNCTION tableurdb_rights_changed();

CREATE TRIGGER views_rights_changed AFTER UPDATE ON views FOR EACH ROW WHEN ((((old.config IS DISTINCT FROM new.config) OR (old.owner_id IS DISTINCT FROM new.owner_id)) OR (old.deleted_at IS DISTINCT FROM new.deleted_at))) EXECUTE FUNCTION tableurdb_view_rule_changed();

CREATE TRIGGER views_rights_removed AFTER DELETE ON views FOR EACH ROW EXECUTE FUNCTION tableurdb_view_rule_changed();

-- Foreign keys ------------------------------------------------------------

ALTER TABLE ONLY access_review_lines
    ADD CONSTRAINT access_review_lines_answered_by_fkey FOREIGN KEY (answered_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY access_review_lines
    ADD CONSTRAINT access_review_lines_group_id_fkey FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE SET NULL;

ALTER TABLE ONLY access_review_lines
    ADD CONSTRAINT access_review_lines_review_id_fkey FOREIGN KEY (review_id) REFERENCES access_reviews(id) ON DELETE CASCADE;

ALTER TABLE ONLY access_review_lines
    ADD CONSTRAINT access_review_lines_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY access_reviews
    ADD CONSTRAINT access_reviews_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY access_reviews
    ADD CONSTRAINT access_reviews_started_by_fkey FOREIGN KEY (started_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY account_attributes
    ADD CONSTRAINT account_attributes_key_fkey FOREIGN KEY (key) REFERENCES person_attributes(key) ON DELETE CASCADE;

ALTER TABLE ONLY account_attributes
    ADD CONSTRAINT account_attributes_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY account_attributes
    ADD CONSTRAINT account_attributes_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY alert_optouts
    ADD CONSTRAINT alert_optouts_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY attachments
    ADD CONSTRAINT attachments_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY attachments
    ADD CONSTRAINT attachments_staged_share_id_fkey FOREIGN KEY (staged_share_id) REFERENCES delegated_accesses(id) ON DELETE CASCADE;

ALTER TABLE ONLY attachments
    ADD CONSTRAINT attachments_table_id_data_tables_id_fk FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY attributions
    ADD CONSTRAINT attributions_given_by_fkey FOREIGN KEY (given_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY audit_events
    ADD CONSTRAINT audit_events_impersonated_user_id_users_id_fk FOREIGN KEY (impersonated_user_id) REFERENCES users(id) ON DELETE RESTRICT;

ALTER TABLE ONLY audit_events
    ADD CONSTRAINT audit_events_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT;

ALTER TABLE ONLY auth_events
    ADD CONSTRAINT auth_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY auth_events
    ADD CONSTRAINT auth_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY automation_matches
    ADD CONSTRAINT automation_matches_automation_id_automations_id_fk FOREIGN KEY (automation_id) REFERENCES automations(id) ON DELETE CASCADE;

ALTER TABLE ONLY automation_run_pace
    ADD CONSTRAINT automation_run_pace_automation_id_fkey FOREIGN KEY (automation_id) REFERENCES automations(id) ON DELETE CASCADE;

ALTER TABLE ONLY automation_runs
    ADD CONSTRAINT automation_runs_automation_id_automations_id_fk FOREIGN KEY (automation_id) REFERENCES automations(id) ON DELETE CASCADE;

ALTER TABLE ONLY automation_runs
    ADD CONSTRAINT automation_runs_triggered_by_users_id_fk FOREIGN KEY (triggered_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY automations
    ADD CONSTRAINT automations_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY automations
    ADD CONSTRAINT automations_table_id_data_tables_id_fk FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY backup_codes
    ADD CONSTRAINT backup_codes_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY backup_runs
    ADD CONSTRAINT backup_runs_asked_by_fkey FOREIGN KEY (asked_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY backup_service
    ADD CONSTRAINT backup_service_asked_by_fkey FOREIGN KEY (asked_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY bases
    ADD CONSTRAINT bases_deleted_by_users_id_fk FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY bases
    ADD CONSTRAINT bases_home_source_id_sources_id_fk FOREIGN KEY (home_source_id) REFERENCES sources(id) ON DELETE RESTRICT;

ALTER TABLE ONLY bases
    ADD CONSTRAINT bases_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id);

ALTER TABLE ONLY comments
    ADD CONSTRAINT comments_author_id_users_id_fk FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE RESTRICT;

ALTER TABLE ONLY comments
    ADD CONSTRAINT comments_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY comments
    ADD CONSTRAINT comments_table_id_data_tables_id_fk FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY dashboard_widgets
    ADD CONSTRAINT dashboard_widgets_dashboard_id_dashboards_id_fk FOREIGN KEY (dashboard_id) REFERENCES dashboards(id) ON DELETE CASCADE;

ALTER TABLE ONLY dashboards
    ADD CONSTRAINT dashboards_base_id_bases_id_fk FOREIGN KEY (base_id) REFERENCES bases(id) ON DELETE CASCADE;

ALTER TABLE ONLY data_columns
    ADD CONSTRAINT data_columns_deleted_by_users_id_fk FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY data_columns
    ADD CONSTRAINT data_columns_table_id_data_tables_id_fk FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY data_tables
    ADD CONSTRAINT data_tables_base_id_bases_id_fk FOREIGN KEY (base_id) REFERENCES bases(id) ON DELETE CASCADE;

ALTER TABLE ONLY data_tables
    ADD CONSTRAINT data_tables_deleted_by_users_id_fk FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY data_tables
    ADD CONSTRAINT data_tables_folder_id_fkey FOREIGN KEY (folder_id) REFERENCES table_folders(id) ON DELETE SET NULL;

ALTER TABLE ONLY data_tables
    ADD CONSTRAINT data_tables_source_id_fkey FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE RESTRICT;

ALTER TABLE ONLY delegated_accesses
    ADD CONSTRAINT delegated_accesses_author_id_fkey FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY delegated_accesses
    ADD CONSTRAINT delegated_accesses_automation_id_fkey FOREIGN KEY (automation_id) REFERENCES automations(id) ON DELETE CASCADE;

ALTER TABLE ONLY delegated_accesses
    ADD CONSTRAINT delegated_accesses_base_id_fkey FOREIGN KEY (base_id) REFERENCES bases(id) ON DELETE CASCADE;

ALTER TABLE ONLY delegated_accesses
    ADD CONSTRAINT delegated_accesses_client_id_fkey FOREIGN KEY (client_id) REFERENCES oauth_clients(id) ON DELETE CASCADE;

ALTER TABLE ONLY delegated_accesses
    ADD CONSTRAINT delegated_accesses_view_id_fkey FOREIGN KEY (view_id) REFERENCES views(id) ON DELETE CASCADE;

ALTER TABLE ONLY deliveries
    ADD CONSTRAINT deliveries_integration_id_fkey FOREIGN KEY (integration_id) REFERENCES instance_integrations(id) ON DELETE CASCADE;

ALTER TABLE ONLY deliveries
    ADD CONSTRAINT deliveries_webhook_id_fkey FOREIGN KEY (webhook_id) REFERENCES webhooks(id) ON DELETE CASCADE;

ALTER TABLE ONLY email_factors
    ADD CONSTRAINT email_factors_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY email_otp_codes
    ADD CONSTRAINT email_otp_codes_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY emergency_access
    ADD CONSTRAINT emergency_access_base_id_fkey FOREIGN KEY (base_id) REFERENCES bases(id) ON DELETE CASCADE;

ALTER TABLE ONLY emergency_access
    ADD CONSTRAINT emergency_access_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY external_enrichment_values
    ADD CONSTRAINT external_enrichment_values_table_id_fkey FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY external_enrichment_values
    ADD CONSTRAINT external_enrichment_values_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY external_status_events
    ADD CONSTRAINT external_status_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT;

ALTER TABLE ONLY external_statuses
    ADD CONSTRAINT external_statuses_table_id_fkey FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY external_statuses
    ADD CONSTRAINT external_statuses_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY external_syncs
    ADD CONSTRAINT external_syncs_table_id_fkey FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY external_syncs
    ADD CONSTRAINT external_syncs_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY external_watches
    ADD CONSTRAINT external_watches_table_id_fkey FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY external_watches
    ADD CONSTRAINT external_watches_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY external_write_steps
    ADD CONSTRAINT external_write_steps_write_id_fkey FOREIGN KEY (write_id) REFERENCES external_writes(id) ON DELETE RESTRICT;

ALTER TABLE ONLY external_writes
    ADD CONSTRAINT external_writes_restores_fkey FOREIGN KEY (restores) REFERENCES external_writes(id) ON DELETE RESTRICT;

ALTER TABLE ONLY external_writes
    ADD CONSTRAINT external_writes_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT;

ALTER TABLE ONLY group_members
    ADD CONSTRAINT group_members_group_id_fkey FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY group_members
    ADD CONSTRAINT group_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY groups
    ADD CONSTRAINT groups_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY instance_integrations
    ADD CONSTRAINT instance_integrations_updated_by_users_id_fk FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY instance_oidc
    ADD CONSTRAINT instance_oidc_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY instance_saml
    ADD CONSTRAINT instance_saml_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY instance_settings
    ADD CONSTRAINT instance_settings_updated_by_users_id_fk FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY instance_siem
    ADD CONSTRAINT instance_siem_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY instance_smtp
    ADD CONSTRAINT instance_smtp_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY instance_syslog
    ADD CONSTRAINT instance_syslog_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY integration_schedules
    ADD CONSTRAINT integration_schedules_integration_id_fk FOREIGN KEY (integration_id) REFERENCES instance_integrations(id) ON DELETE CASCADE;

ALTER TABLE ONLY invitations
    ADD CONSTRAINT invitations_base_id_bases_id_fk FOREIGN KEY (base_id) REFERENCES bases(id) ON DELETE CASCADE;

ALTER TABLE ONLY invitations
    ADD CONSTRAINT invitations_invited_by_users_id_fk FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY invitations
    ADD CONSTRAINT invitations_made_role_id_fkey FOREIGN KEY (made_role_id) REFERENCES made_roles(id) ON DELETE CASCADE;

ALTER TABLE ONLY jobs
    ADD CONSTRAINT jobs_base_id_bases_id_fk FOREIGN KEY (base_id) REFERENCES bases(id) ON DELETE SET NULL;

ALTER TABLE ONLY jobs
    ADD CONSTRAINT jobs_table_id_data_tables_id_fk FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE SET NULL;

ALTER TABLE ONLY jobs
    ADD CONSTRAINT jobs_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY live_sockets
    ADD CONSTRAINT live_sockets_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY login_challenges
    ADD CONSTRAINT login_challenges_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY made_roles
    ADD CONSTRAINT made_roles_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY notification_defaults
    ADD CONSTRAINT notification_defaults_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY notification_digest_items
    ADD CONSTRAINT notification_digest_items_table_id_fkey FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE SET NULL;

ALTER TABLE ONLY notification_digest_items
    ADD CONSTRAINT notification_digest_items_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY notification_mutes
    ADD CONSTRAINT notification_mutes_base_id_fkey FOREIGN KEY (base_id) REFERENCES bases(id) ON DELETE CASCADE;

ALTER TABLE ONLY notification_mutes
    ADD CONSTRAINT notification_mutes_table_id_fkey FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY notification_mutes
    ADD CONSTRAINT notification_mutes_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY notification_preferences
    ADD CONSTRAINT notification_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY notifications
    ADD CONSTRAINT notifications_actor_id_users_id_fk FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY notifications
    ADD CONSTRAINT notifications_comment_id_comments_id_fk FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE;

ALTER TABLE ONLY notifications
    ADD CONSTRAINT notifications_table_id_data_tables_id_fk FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY notifications
    ADD CONSTRAINT notifications_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY oauth_authorization_codes
    ADD CONSTRAINT oauth_authorization_codes_access_id_fkey FOREIGN KEY (access_id) REFERENCES delegated_accesses(id) ON DELETE CASCADE;

ALTER TABLE ONLY oauth_authorization_codes
    ADD CONSTRAINT oauth_authorization_codes_client_id_fk FOREIGN KEY (client_id) REFERENCES oauth_clients(id) ON DELETE CASCADE;

ALTER TABLE ONLY oauth_authorization_codes
    ADD CONSTRAINT oauth_authorization_codes_user_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY oauth_clients
    ADD CONSTRAINT oauth_clients_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY oauth_refresh_tokens
    ADD CONSTRAINT oauth_refresh_tokens_access_id_fk FOREIGN KEY (access_id) REFERENCES delegated_accesses(id) ON DELETE CASCADE;

ALTER TABLE ONLY oauth_refresh_tokens
    ADD CONSTRAINT oauth_refresh_tokens_client_id_fk FOREIGN KEY (client_id) REFERENCES oauth_clients(id) ON DELETE CASCADE;

ALTER TABLE ONLY oauth_refresh_tokens
    ADD CONSTRAINT oauth_refresh_tokens_user_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY password_hashes
    ADD CONSTRAINT password_hashes_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY password_resets
    ADD CONSTRAINT password_resets_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY password_resets
    ADD CONSTRAINT password_resets_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY person_attributes
    ADD CONSTRAINT person_attributes_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY pins
    ADD CONSTRAINT pins_base_id_fkey FOREIGN KEY (base_id) REFERENCES bases(id) ON DELETE CASCADE;

ALTER TABLE ONLY pins
    ADD CONSTRAINT pins_table_id_fkey FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY pins
    ADD CONSTRAINT pins_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY recent_tables
    ADD CONSTRAINT recent_tables_table_id_fkey FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY recent_tables
    ADD CONSTRAINT recent_tables_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY relations
    ADD CONSTRAINT relations_from_column_id_data_columns_id_fk FOREIGN KEY (from_column_id) REFERENCES data_columns(id) ON DELETE CASCADE;

ALTER TABLE ONLY relations
    ADD CONSTRAINT relations_to_table_id_data_tables_id_fk FOREIGN KEY (to_table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY relaxations
    ADD CONSTRAINT relaxations_enabled_by_fkey FOREIGN KEY (enabled_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY relaxations
    ADD CONSTRAINT relaxations_source_id_fkey FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE CASCADE;

ALTER TABLE ONLY restore_points
    ADD CONSTRAINT restore_points_base_id_fkey FOREIGN KEY (base_id) REFERENCES bases(id) ON DELETE CASCADE;

ALTER TABLE ONLY restore_points
    ADD CONSTRAINT restore_points_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY attributions
    ADD CONSTRAINT role_bindings_group_id_fkey FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY attributions
    ADD CONSTRAINT role_bindings_made_role_id_fkey FOREIGN KEY (made_role_id) REFERENCES made_roles(id) ON DELETE RESTRICT;

ALTER TABLE ONLY attributions
    ADD CONSTRAINT role_bindings_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY role_end_notices
    ADD CONSTRAINT role_end_notices_attribution_id_fkey FOREIGN KEY (attribution_id) REFERENCES attributions(id) ON DELETE CASCADE;

ALTER TABLE ONLY row_signatures
    ADD CONSTRAINT row_signatures_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT;

ALTER TABLE ONLY sessions
    ADD CONSTRAINT sessions_impersonated_user_id_users_id_fk FOREIGN KEY (impersonated_user_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY sessions
    ADD CONSTRAINT sessions_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY source_load_minute
    ADD CONSTRAINT source_load_minute_source_id_fkey FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE CASCADE;

ALTER TABLE ONLY sources
    ADD CONSTRAINT sources_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY sso_identities
    ADD CONSTRAINT sso_identities_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY staged_uploads
    ADD CONSTRAINT staged_uploads_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY status_circuits
    ADD CONSTRAINT status_circuits_duplicated_from_id_fkey FOREIGN KEY (duplicated_from_id) REFERENCES status_circuits(id) ON DELETE SET NULL;

ALTER TABLE ONLY status_circuits
    ADD CONSTRAINT status_circuits_table_id_fkey FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY status_states
    ADD CONSTRAINT status_states_circuit_id_fkey FOREIGN KEY (circuit_id) REFERENCES status_circuits(id) ON DELETE CASCADE;

ALTER TABLE ONLY status_transition_grants
    ADD CONSTRAINT status_transition_grants_made_role_id_fkey FOREIGN KEY (made_role_id) REFERENCES made_roles(id) ON DELETE CASCADE;

ALTER TABLE ONLY status_transition_grants
    ADD CONSTRAINT status_transition_grants_transition_id_fkey FOREIGN KEY (transition_id) REFERENCES status_transitions(id) ON DELETE CASCADE;

ALTER TABLE ONLY status_transitions
    ADD CONSTRAINT status_transitions_circuit_id_fkey FOREIGN KEY (circuit_id) REFERENCES status_circuits(id) ON DELETE CASCADE;

ALTER TABLE ONLY status_transitions
    ADD CONSTRAINT status_transitions_from_state_id_fkey FOREIGN KEY (from_state_id) REFERENCES status_states(id) ON DELETE CASCADE;

ALTER TABLE ONLY status_transitions
    ADD CONSTRAINT status_transitions_to_state_id_fkey FOREIGN KEY (to_state_id) REFERENCES status_states(id) ON DELETE CASCADE;

ALTER TABLE ONLY table_folders
    ADD CONSTRAINT table_folders_base_id_fkey FOREIGN KEY (base_id) REFERENCES bases(id) ON DELETE CASCADE;

ALTER TABLE ONLY table_folders
    ADD CONSTRAINT table_folders_deleted_by_fkey FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY totp_secrets
    ADD CONSTRAINT totp_secrets_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY views
    ADD CONSTRAINT views_deleted_by_users_id_fk FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY views
    ADD CONSTRAINT views_owner_id_users_id_fk FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY views
    ADD CONSTRAINT views_table_id_data_tables_id_fk FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY webauthn_challenges
    ADD CONSTRAINT webauthn_challenges_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY webauthn_credentials
    ADD CONSTRAINT webauthn_credentials_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY webhooks
    ADD CONSTRAINT webhooks_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE ONLY webhooks
    ADD CONSTRAINT webhooks_table_id_data_tables_id_fk FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE;

ALTER TABLE ONLY workspace_members
    ADD CONSTRAINT workspace_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE ONLY workspace_members
    ADD CONSTRAINT workspace_members_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;

ALTER TABLE ONLY workspaces
    ADD CONSTRAINT workspaces_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;

-- Rights ------------------------------------------------------------------

REVOKE ALL ON FUNCTION tableurdb_add_column(tbl text, col text, field_type text, default_value text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_add_link_column(tbl text, col text, target text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_advance_row_place(tbl text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_attach_compliance_circuit(target_table uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_conversion_add_column(tbl text, col text, field_type text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_conversion_add_marks(tbl text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_conversion_drop_columns(tbl text, col text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_conversion_drop_guard(tbl text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_conversion_guard(tbl text, job text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_conversion_rename_index(tbl text, col text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_conversion_switch(tbl text, col text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_conversion_unique_index(tbl text, col text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_create_file_index(tbl text, col text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_create_junction(junction text, left_table text, right_table text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_create_link_index(tbl text, col text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_create_sort_index(tbl text, col text, direction text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_create_table(tbl text, columns text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_create_unique_index(tbl text, col text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_data_table_circuit() FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_drop_column(tbl text, col text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_drop_sort_index(tbl text, idx text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_drop_table(tbl text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_drop_unique_index(tbl text, col text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_duplicate_status_circuit(source uuid, target_table uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_erase_account(target uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_note_structure_loss(tbl text, col text, held bigint) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_purge_audit_events(days integer, at_time timestamp with time zone, batch integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_purge_auth_events(days integer, at_time timestamp with time zone) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_save_status_circuit(target_table uuid, definition jsonb, remap jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_sealing_states(tbl text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_set_column_default(tbl text, col text, field_type text, default_value text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_set_row_number(tbl text, last_number text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_signed_rows_holding(tbl text, col text) FROM PUBLIC;

REVOKE ALL ON FUNCTION tableurdb_sort_index_target(tbl text, col text, direction text) FROM PUBLIC;

-- What the product ships with ---------------------------------------------

SELECT set_config('tableurdb.migrate', 'on', true);

INSERT INTO users (id, email, display_name, created_at, disabled_at, scim_external_id, scim_user_name, deprovisioned_at, failed_sign_ins, locked_at, active_at, inactivity_warned_at, disabled_reason, last_sign_in_at, scim_given_name, scim_family_name, locale) VALUES
  ('00000000-0000-0000-0000-000000000000', 'erased@users.invalid', 'Erased account', now(), now(), NULL, NULL, NULL, 0, NULL, now(), NULL, NULL, NULL, NULL, NULL, NULL);

INSERT INTO backup_service (id, seen_at, free_bytes, trouble, files_elsewhere, fixed_recipient, fixed_keep_days, running_since, asked_at, asked_by) VALUES
  (true, NULL, NULL, NULL, false, NULL, NULL, NULL, NULL, NULL);

INSERT INTO sign_in_feeds (collector, sent_order, horizon_order, horizon_xact, early_at, early_id, early_done, sent_at, failed_at) VALUES
  ('siem', 0, NULL, NULL, NULL, NULL, true, NULL, NULL),
  ('syslog', 0, NULL, NULL, NULL, NULL, true, NULL, NULL);

INSERT INTO status_circuits (id, table_id, key, name, system, duplicated_from_id, created_at, updated_at) VALUES
  ('c0000000-0000-7000-8000-000000000001', NULL, 'compliance', 'Compliance', true, NULL, now(), now()),
  ('c0000000-0000-7000-8000-000000000002', NULL, 'simple_review', 'Simple review', true, NULL, now(), now()),
  ('c0000000-0000-7000-8000-000000000003', NULL, 'dual_approval', 'Dual approval', true, NULL, now(), now());

INSERT INTO status_states (id, circuit_id, key, label, is_initial, row_writable, writable_fields, allow_delete, seal, "position") VALUES
  ('c0000000-0000-7000-8000-000000000011', 'c0000000-0000-7000-8000-000000000001', 'draft', 'Draft', true, true, NULL, true, false, 0),
  ('c0000000-0000-7000-8000-000000000012', 'c0000000-0000-7000-8000-000000000001', 'submitted', 'Submitted', false, true, NULL, true, false, 1),
  ('c0000000-0000-7000-8000-000000000013', 'c0000000-0000-7000-8000-000000000001', 'locked', 'Locked', false, false, NULL, false, true, 2),
  ('c0000000-0000-7000-8000-000000000014', 'c0000000-0000-7000-8000-000000000001', 'signed', 'Signed', false, false, NULL, false, true, 3),
  ('c0000000-0000-7000-8000-000000000031', 'c0000000-0000-7000-8000-000000000002', 'draft', 'Draft', true, true, NULL, true, false, 0),
  ('c0000000-0000-7000-8000-000000000032', 'c0000000-0000-7000-8000-000000000002', 'in_review', 'In review', false, false, NULL, false, false, 1),
  ('c0000000-0000-7000-8000-000000000033', 'c0000000-0000-7000-8000-000000000002', 'approved', 'Approved', false, false, NULL, false, true, 2),
  ('c0000000-0000-7000-8000-000000000051', 'c0000000-0000-7000-8000-000000000003', 'draft', 'Draft', true, true, NULL, true, false, 0),
  ('c0000000-0000-7000-8000-000000000052', 'c0000000-0000-7000-8000-000000000003', 'submitted', 'Submitted', false, true, NULL, true, false, 1),
  ('c0000000-0000-7000-8000-000000000053', 'c0000000-0000-7000-8000-000000000003', 'approved_once', 'Approved once', false, false, NULL, false, false, 2),
  ('c0000000-0000-7000-8000-000000000054', 'c0000000-0000-7000-8000-000000000003', 'approved', 'Approved', false, false, NULL, false, true, 3);

INSERT INTO status_transitions (id, circuit_id, from_state_id, to_state_id, key, label, require_reason, require_fields, signature, four_eyes, "position") VALUES
  ('c0000000-0000-7000-8000-000000000021', 'c0000000-0000-7000-8000-000000000001', 'c0000000-0000-7000-8000-000000000011', 'c0000000-0000-7000-8000-000000000012', 'submit', 'Submit', false, '{}', 'none', false, 0),
  ('c0000000-0000-7000-8000-000000000022', 'c0000000-0000-7000-8000-000000000001', 'c0000000-0000-7000-8000-000000000012', 'c0000000-0000-7000-8000-000000000013', 'lock', 'Lock', false, '{}', 'none', false, 1),
  ('c0000000-0000-7000-8000-000000000023', 'c0000000-0000-7000-8000-000000000001', 'c0000000-0000-7000-8000-000000000013', 'c0000000-0000-7000-8000-000000000014', 'sign', 'Sign', false, '{}', 'password', false, 2),
  ('c0000000-0000-7000-8000-000000000024', 'c0000000-0000-7000-8000-000000000001', 'c0000000-0000-7000-8000-000000000013', 'c0000000-0000-7000-8000-000000000011', 'unlock', 'Unlock', false, '{}', 'none', false, 3),
  ('c0000000-0000-7000-8000-000000000025', 'c0000000-0000-7000-8000-000000000001', 'c0000000-0000-7000-8000-000000000014', 'c0000000-0000-7000-8000-000000000011', 'unlock', 'Unlock', false, '{}', 'none', false, 4),
  ('c0000000-0000-7000-8000-000000000041', 'c0000000-0000-7000-8000-000000000002', 'c0000000-0000-7000-8000-000000000031', 'c0000000-0000-7000-8000-000000000032', 'submit', 'Submit for review', false, '{}', 'none', false, 0),
  ('c0000000-0000-7000-8000-000000000042', 'c0000000-0000-7000-8000-000000000002', 'c0000000-0000-7000-8000-000000000032', 'c0000000-0000-7000-8000-000000000033', 'approve', 'Approve', false, '{}', 'none', false, 1),
  ('c0000000-0000-7000-8000-000000000043', 'c0000000-0000-7000-8000-000000000002', 'c0000000-0000-7000-8000-000000000032', 'c0000000-0000-7000-8000-000000000031', 'reject', 'Reject', false, '{}', 'none', false, 2),
  ('c0000000-0000-7000-8000-000000000061', 'c0000000-0000-7000-8000-000000000003', 'c0000000-0000-7000-8000-000000000051', 'c0000000-0000-7000-8000-000000000052', 'submit', 'Submit', false, '{}', 'none', false, 0),
  ('c0000000-0000-7000-8000-000000000062', 'c0000000-0000-7000-8000-000000000003', 'c0000000-0000-7000-8000-000000000052', 'c0000000-0000-7000-8000-000000000053', 'approve_first', 'First approval', false, '{}', 'none', false, 1),
  ('c0000000-0000-7000-8000-000000000063', 'c0000000-0000-7000-8000-000000000003', 'c0000000-0000-7000-8000-000000000053', 'c0000000-0000-7000-8000-000000000054', 'approve_second', 'Second approval', false, '{}', 'none', true, 2),
  ('c0000000-0000-7000-8000-000000000064', 'c0000000-0000-7000-8000-000000000003', 'c0000000-0000-7000-8000-000000000052', 'c0000000-0000-7000-8000-000000000051', 'reject', 'Reject', false, '{}', 'none', false, 3),
  ('c0000000-0000-7000-8000-000000000065', 'c0000000-0000-7000-8000-000000000003', 'c0000000-0000-7000-8000-000000000053', 'c0000000-0000-7000-8000-000000000051', 'reject', 'Reject', false, '{}', 'none', false, 4);

INSERT INTO status_transition_grants (transition_id, role_key, made_role_id) VALUES
  ('c0000000-0000-7000-8000-000000000021', 'editor', NULL),
  ('c0000000-0000-7000-8000-000000000021', 'owner', NULL),
  ('c0000000-0000-7000-8000-000000000022', 'owner', NULL),
  ('c0000000-0000-7000-8000-000000000023', 'owner', NULL),
  ('c0000000-0000-7000-8000-000000000024', 'owner', NULL),
  ('c0000000-0000-7000-8000-000000000025', 'owner', NULL),
  ('c0000000-0000-7000-8000-000000000041', 'editor', NULL),
  ('c0000000-0000-7000-8000-000000000041', 'owner', NULL),
  ('c0000000-0000-7000-8000-000000000042', 'owner', NULL),
  ('c0000000-0000-7000-8000-000000000043', 'owner', NULL),
  ('c0000000-0000-7000-8000-000000000061', 'editor', NULL),
  ('c0000000-0000-7000-8000-000000000061', 'owner', NULL),
  ('c0000000-0000-7000-8000-000000000062', 'owner', NULL),
  ('c0000000-0000-7000-8000-000000000063', 'owner', NULL),
  ('c0000000-0000-7000-8000-000000000064', 'owner', NULL),
  ('c0000000-0000-7000-8000-000000000065', 'owner', NULL);
