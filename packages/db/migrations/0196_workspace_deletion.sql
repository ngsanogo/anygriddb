-- A workspace is deleted for good (ADR 0213). The mark 0195 left on one
-- gave it back to nobody, and kept its name and its teams out of sight.
-- One that holds a base, made while it was being deleted, comes back.
-- The migration flag is on so the catalog trail does not ask for an
-- account while these rows go.
SELECT set_config('anygrid.migrate', 'on', true);

DELETE FROM "workspaces" w
WHERE w.deleted_at IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "bases" b WHERE b.workspace_id = w.id);

-- Their indexes go with the columns.
ALTER TABLE "workspaces"
  DROP COLUMN "deleted_at",
  DROP COLUMN "deleted_by";
