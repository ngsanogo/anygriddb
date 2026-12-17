-- Workspaces above bases (ADR 0209). Existing bases are grouped by the
-- earliest owner of each, into one workspace named after that owner's
-- oldest base. A base with no account on it keeps a workspace of its own.
-- Nothing is dropped. The migration flag is on so the catalog trail does
-- not ask for an account while these rows are written.
SELECT set_config('anygrid.migrate', 'on', true);

CREATE TABLE "workspaces" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "description" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "created_by" uuid REFERENCES "users" ("id") ON DELETE SET NULL,
  "deleted_at" timestamptz,
  "deleted_by" uuid REFERENCES "users" ("id") ON DELETE SET NULL,
  CONSTRAINT "workspaces_name"
    CHECK (char_length(btrim("name")) BETWEEN 1 AND 80),
  CONSTRAINT "workspaces_description"
    CHECK ("description" IS NULL OR char_length("description") <= 2000)
);

CREATE INDEX "workspaces_created_by" ON "workspaces" ("created_by")
  WHERE "created_by" IS NOT NULL;
CREATE INDEX "workspaces_deleted_by" ON "workspaces" ("deleted_by")
  WHERE "deleted_by" IS NOT NULL;

CREATE TABLE "workspace_members" (
  "workspace_id" uuid NOT NULL REFERENCES "workspaces" ("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "role" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("workspace_id", "user_id"),
  CONSTRAINT "workspace_members_role" CHECK ("role" IN ('owner', 'member'))
);

CREATE INDEX "workspace_members_user" ON "workspace_members" ("user_id");

CREATE TRIGGER audit_catalog
  AFTER INSERT OR UPDATE OR DELETE ON "workspaces"
  FOR EACH ROW
  EXECUTE FUNCTION audit_catalog();

CREATE TRIGGER audit_catalog
  AFTER INSERT OR UPDATE OR DELETE ON "workspace_members"
  FOR EACH ROW
  EXECUTE FUNCTION audit_catalog();

-- Which account a base follows into a workspace: its earliest live owner,
-- else the earliest account that holds a role on the base.
CREATE TEMP TABLE "base_anchor" (
  "base_id" uuid PRIMARY KEY,
  "anchor" uuid
) ON COMMIT DROP;

INSERT INTO "base_anchor" ("base_id", "anchor")
SELECT b.id,
  COALESCE(
    (
      SELECT a.user_id
      FROM attributions a
      WHERE a.scope = 'base'
        AND a.scope_id = b.id
        AND a.user_id IS NOT NULL
        AND a.role = 'owner'
        AND (a.ends_at IS NULL OR a.ends_at > now())
      ORDER BY a.created_at, a.id
      LIMIT 1
    ),
    (
      SELECT a.user_id
      FROM attributions a
      WHERE a.scope = 'base'
        AND a.scope_id = b.id
        AND a.user_id IS NOT NULL
      ORDER BY a.created_at, a.id
      LIMIT 1
    )
  )
FROM bases b;

-- One workspace per account that anchors at least one base.
ALTER TABLE "workspaces" ADD COLUMN "anchor_user" uuid;
ALTER TABLE "workspaces" ADD COLUMN "anchor_base" uuid;

INSERT INTO "workspaces" ("name", "created_by", "anchor_user")
SELECT picked.name, anchor.anchor, anchor.anchor
FROM (SELECT DISTINCT anchor FROM base_anchor WHERE anchor IS NOT NULL) anchor
JOIN LATERAL (
  SELECT b.name
  FROM base_anchor ba
  JOIN bases b ON b.id = ba.base_id
  WHERE ba.anchor = anchor.anchor
  ORDER BY b.created_at, b.id
  LIMIT 1
) picked ON true;

-- A base nobody holds: a workspace of its own, so it is not left out.
INSERT INTO "workspaces" ("name", "anchor_base")
SELECT b.name, b.id
FROM bases b
JOIN base_anchor ba ON ba.base_id = b.id
WHERE ba.anchor IS NULL;

ALTER TABLE "bases" ADD COLUMN "workspace_id" uuid;

UPDATE "bases" b
SET "workspace_id" = w.id
FROM base_anchor ba
JOIN workspaces w ON w.anchor_user = ba.anchor
WHERE ba.base_id = b.id
  AND ba.anchor IS NOT NULL;

UPDATE "bases" b
SET "workspace_id" = w.id
FROM workspaces w
WHERE w.anchor_base = b.id;

ALTER TABLE "bases"
  ADD CONSTRAINT "bases_workspace"
  FOREIGN KEY ("workspace_id") REFERENCES "workspaces" ("id");

ALTER TABLE "bases" ALTER COLUMN "workspace_id" SET NOT NULL;

CREATE INDEX "bases_workspace" ON "bases" ("workspace_id");

-- Owners of a base in the workspace own it. Everyone else with a role on
-- one of its bases is a member. A role on a table alone does not join it.
INSERT INTO "workspace_members" ("workspace_id", "user_id", "role")
SELECT b.workspace_id,
  a.user_id,
  CASE
    WHEN bool_or(
      a.role = 'owner' AND (a.ends_at IS NULL OR a.ends_at > now())
    ) THEN 'owner'
    ELSE 'member'
  END
FROM attributions a
JOIN bases b ON a.scope = 'base' AND a.scope_id = b.id
WHERE a.user_id IS NOT NULL
GROUP BY b.workspace_id, a.user_id;

INSERT INTO "workspace_members" ("workspace_id", "user_id", "role")
SELECT w.id, w.created_by, 'owner'
FROM workspaces w
WHERE w.created_by IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM workspace_members m
    WHERE m.workspace_id = w.id AND m.user_id = w.created_by
  );

-- A base whose only owner is a group has no account of its own. The
-- group's members own the workspace, or it would keep its bases and
-- never take an owner afterwards.
INSERT INTO "workspace_members" ("workspace_id", "user_id", "role")
SELECT DISTINCT b.workspace_id, gm.user_id, 'owner'
FROM attributions a
JOIN bases b ON a.scope = 'base' AND a.scope_id = b.id
JOIN group_members gm ON gm.group_id = a.group_id
WHERE a.group_id IS NOT NULL
  AND a.role = 'owner'
  AND (a.ends_at IS NULL OR a.ends_at > now())
  AND gm.user_id <> '00000000-0000-0000-0000-000000000000'
  AND NOT EXISTS (
    SELECT 1 FROM workspace_members m
    WHERE m.workspace_id = b.workspace_id AND m.role = 'owner'
  )
ON CONFLICT ("workspace_id", "user_id") DO UPDATE
SET "role" = 'owner';

ALTER TABLE "workspaces" DROP COLUMN "anchor_user";
ALTER TABLE "workspaces" DROP COLUMN "anchor_base";

-- A team is a group that belongs to one workspace. Instance groups stay
-- without one, and keep a unique name among themselves. Two teams in
-- different workspaces may share a name.
ALTER TABLE "groups"
  ADD COLUMN "workspace_id" uuid REFERENCES "workspaces" ("id") ON DELETE CASCADE;

CREATE INDEX "groups_workspace" ON "groups" ("workspace_id")
  WHERE "workspace_id" IS NOT NULL;

DROP INDEX "groups_display_name";

CREATE UNIQUE INDEX "groups_display_name"
  ON "groups" (lower("display_name"))
  WHERE "workspace_id" IS NULL;

CREATE UNIQUE INDEX "groups_team_name"
  ON "groups" ("workspace_id", lower("display_name"))
  WHERE "workspace_id" IS NOT NULL;
