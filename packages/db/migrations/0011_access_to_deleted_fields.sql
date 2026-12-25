-- What a rule on a table says of the access to a field deleted for good goes
-- to a name no field can take, as a condition on it does: a field made later
-- under the old name took up the access the rule once gave. An entry stays in
-- its place, since a rule that names no field at all shows every one.
SELECT set_config('tableurdb.migrate', 'on', true);

UPDATE attributions a
   SET field_access = left_over.entries || '{"tableurdb_removed": "hide"}'::jsonb
  FROM (
    SELECT r.id,
           coalesce(
             jsonb_object_agg(e.key, e.value) FILTER (WHERE c.id IS NOT NULL),
             '{}'::jsonb
           ) AS entries
      FROM attributions r
     CROSS JOIN LATERAL jsonb_each(r.field_access) AS e
      LEFT JOIN data_columns c ON c.table_id = r.scope_id AND c.name = e.key
     WHERE r.scope = 'table' AND r.field_access IS NOT NULL
     GROUP BY r.id
    HAVING bool_or(c.id IS NULL AND e.key <> 'tableurdb_removed')
  ) AS left_over
 WHERE a.id = left_over.id;
