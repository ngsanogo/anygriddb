-- A shared view that limits members is their rule (ADR 0215): the sockets
-- open on its table ask their rights again when what it lets out changes,
-- as they do when the rule itself changes (0162). A change of a view's
-- name or place, or of a view that limits nobody, says nothing.
CREATE INDEX "attributions_view_ids" ON "attributions"
  USING gin ("view_ids") WHERE "view_ids" IS NOT NULL;--> statement-breakpoint
CREATE FUNCTION "ag_view_rule_changed"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "attributions" a
    WHERE a."view_ids" IS NOT NULL AND a."view_ids" @> ARRAY[OLD."id"]
  ) THEN
    PERFORM pg_notify(
      'anygriddb_realtime',
      '{"c":"rights","m":"{\"type\":\"rights\"}"}'
    );
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "views_rights_changed"
  AFTER UPDATE ON "views"
  FOR EACH ROW
  WHEN (
    (OLD."config", OLD."owner_id", OLD."deleted_at")
      IS DISTINCT FROM (NEW."config", NEW."owner_id", NEW."deleted_at")
  )
  EXECUTE FUNCTION "ag_view_rule_changed"();--> statement-breakpoint
CREATE TRIGGER "views_rights_removed"
  AFTER DELETE ON "views"
  FOR EACH ROW EXECUTE FUNCTION "ag_view_rule_changed"();
