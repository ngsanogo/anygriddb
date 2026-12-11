-- A view sorted by a field reads its pages by an index (ADR 0195): the
-- field's value as reads order by it, empty cells last, then the place and
-- the number. The application asks the owner for it: it owns no table (ADR
-- 0119). The value is what the column's own type says, read here, never a
-- statement the caller gives.
CREATE OR REPLACE FUNCTION ag_index_name(tbl text, col text, kind text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, pg_temp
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
$$;--> statement-breakpoint
-- What a sort index is built on: `ON public.<table> (<value>, ag_position,
-- ag_seq)`. A text orders by its lowercase, an empty one as no value; a
-- number, a date and an instant as they are; a checkbox as 1 or 0. Any other
-- column is refused: reads do not order it by a value an index holds.
CREATE FUNCTION ag_sort_index_target(tbl text, col text, direction text)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  sql_type regtype;
  value text;
BEGIN
  PERFORM ag_assert_table_name(tbl);
  PERFORM ag_assert_field_column(col);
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
    'ON public.%I (%s%s, "ag_position", "ag_seq")',
    tbl, value, CASE WHEN direction = 'desc' THEN ' DESC NULLS LAST' ELSE '' END
  );
END;
$$;--> statement-breakpoint
-- Built in the caller's transaction: the table's writes wait while it builds,
-- so it waits two seconds at most for those under way. A large table's index
-- is built beside the writes by the owner (`anygriddb database indexes`).
CREATE FUNCTION ag_create_sort_index(tbl text, col text, direction text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  target text := ag_sort_index_target(tbl, col, direction);
BEGIN
  PERFORM set_config('lock_timeout', '2s', true);
  EXECUTE format(
    'CREATE INDEX IF NOT EXISTS %I %s',
    ag_index_name(tbl, col, CASE WHEN direction = 'desc' THEN 'sd' ELSE 'sa' END),
    target
  );
END;
$$;--> statement-breakpoint
-- Drops a sort index of a table of rows, and nothing else: a name of another
-- kind, or of another table's index, is refused.
CREATE FUNCTION ag_drop_sort_index(tbl text, idx text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM ag_assert_table_name(tbl);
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
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION
  ag_sort_index_target(text, text, text),
  ag_create_sort_index(text, text, text),
  ag_drop_sort_index(text, text)
FROM PUBLIC;
