-- A source is a database that speaks SQL (ADR 0206). One that does not is
-- deleted with the version before, by an administrator who knows what its
-- tables fed: nothing here deletes a base's tables for its owners. The check
-- beside this file refuses before any migration runs (ADR 0106); this
-- refusal is for a database that reaches the migration another way. An enum
-- keeps every value it was ever given, so the type is made again without
-- them.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "sources" WHERE "engine"::text IN ('mongodb', 'opensearch')
  ) THEN
    RAISE EXCEPTION 'This version no longer reads MongoDB, FerretDB or OpenSearch. Start the version before again and, with it, export the rows you want to keep from the tables of those sources, delete the tables from their bases, then from each base''s trash, then the sources themselves in Administration. Then upgrade'
      USING ERRCODE = 'feature_not_supported';
  END IF;
END
$$;--> statement-breakpoint
-- The trigger names the column, which a change of type refuses: it comes
-- back below as migration 0159 left it.
DROP TRIGGER audit_catalog_settings ON sources;--> statement-breakpoint
ALTER TYPE "public"."source_engine" RENAME TO "source_engine_before_0190";--> statement-breakpoint
CREATE TYPE "public"."source_engine" AS ENUM (
  'postgres', 'mysql', 'mariadb', 'sqlserver', 'oracle'
);--> statement-breakpoint
ALTER TABLE "sources"
  ALTER COLUMN "engine" TYPE "public"."source_engine"
  USING "engine"::text::"public"."source_engine";--> statement-breakpoint
DROP TYPE "public"."source_engine_before_0190";--> statement-breakpoint
CREATE TRIGGER audit_catalog_settings
  AFTER UPDATE OF "name", "engine", "host", "port", "database", "username",
    "password_changed_at", "tls_ca", "connection_limit", "query_timeout_ms",
    "time_zone", "side_schema", "replica_host", "replica_port",
    "replica_database", "replica_username"
  ON sources
  FOR EACH ROW
  EXECUTE FUNCTION audit_catalog();--> statement-breakpoint
-- Values a copy of such a store could not keep in their field's type: a
-- client's table has its types, and a copy of one leaves none out.
ALTER TABLE "external_syncs" DROP COLUMN "left_out";
