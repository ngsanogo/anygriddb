-- A text sorts by its first 500 characters (ADR 0224). The index of a view's
-- sort held the whole text: PostgreSQL refuses a row whose index entry passes
-- some 2,700 bytes, so a long text could no longer be written in a field that
-- a view sorted by.
CREATE OR REPLACE FUNCTION tableurdb_sort_index_target(tbl text, col text, direction text) RETURNS text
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
    value := format('lower(left(nullif(%I, %L), 500))', col, '');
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

-- The indexes of texts made so far hold them whole. They go here; the task the
-- start asks for builds them again on what the reads now order by, and the
-- tables' owner those of large tables.
DO $$
DECLARE
  idx regclass;
BEGIN
  FOR idx IN
    SELECT x.indexrelid::regclass
      FROM pg_index x
      JOIN pg_class c ON c.oid = x.indexrelid
      JOIN pg_class t ON t.oid = x.indrelid
     WHERE c.relnamespace = 'public'::regnamespace
       AND left(t.relname, 2) = 't_'
       AND c.relname ~ '^s[ad]_[a-z0-9_]{1,16}_[0-9a-f]{8}$'
       AND pg_get_indexdef(x.indexrelid) LIKE '%lower(NULLIF(%'
  LOOP
    EXECUTE format('DROP INDEX %s', idx);
  END LOOP;
END;
$$;
