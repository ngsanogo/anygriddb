-- A table attribution may name the shared views its reader may open.
-- Null keeps every shared view, which is what every attribution does today.
-- A role on a base has no list: roles add, and an open one keeps every view.
ALTER TABLE "attributions"
  ADD COLUMN "view_ids" uuid[],
  ADD CONSTRAINT "attributions_views_on_a_table"
    CHECK ("view_ids" IS NULL OR "scope"::text = 'table');
