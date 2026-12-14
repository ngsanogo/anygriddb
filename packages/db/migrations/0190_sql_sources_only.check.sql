-- Asked before any pending migration runs (ADR 0106): refused here, the
-- upgrade changes nothing, and the version before starts again to keep the
-- rows and delete the sources.
DO $$
BEGIN
  IF to_regclass('public.sources') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM "sources" WHERE "engine"::text IN ('mongodb', 'opensearch')
    ) THEN
      RAISE EXCEPTION 'This version no longer reads MongoDB, FerretDB or OpenSearch. Start the version before again and, with it, export the rows you want to keep from the tables of those sources, delete the tables from their bases, then from each base''s trash, then the sources themselves in Administration. Then upgrade'
        USING ERRCODE = 'feature_not_supported';
    END IF;
  END IF;
END
$$;
