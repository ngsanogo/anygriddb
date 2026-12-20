-- An automation that fails tells its author, under a notice of its own: the
-- one that existed is what an automation's "notify" action sends, whatever
-- its name said. Once a day at most for each automation.
ALTER TYPE "public"."notification_kind" ADD VALUE IF NOT EXISTS 'automation_failed';

ALTER TABLE "automations" ADD COLUMN "failure_told_at" timestamptz;

ALTER TABLE "notification_defaults"
  DROP CONSTRAINT "notification_defaults_event",
  ADD CONSTRAINT "notification_defaults_event" CHECK (
    "event" IN (
      'mention',
      'reply',
      'assigned',
      'automation',
      'automation_failed',
      'webhook_disabled',
      'row_changed',
      'role_given',
      'owner_named',
      'role_ending',
      'access_review',
      'account_locked',
      'admin_access',
      'acting_as',
      'acting_as_bases',
      'password_changed',
      'factors_removed',
      'factor_added',
      'sso_linked',
      'locked',
      'inactive_soon',
      'inactive_disabled'
    )
  );

ALTER TABLE "notification_preferences"
  DROP CONSTRAINT "notification_preferences_event",
  ADD CONSTRAINT "notification_preferences_event" CHECK (
    "event" IN (
      'mention',
      'reply',
      'assigned',
      'automation',
      'automation_failed',
      'webhook_disabled',
      'row_changed',
      'role_given',
      'owner_named',
      'role_ending',
      'access_review',
      'account_locked',
      'admin_access',
      'acting_as',
      'acting_as_bases',
      'password_changed',
      'factors_removed',
      'factor_added',
      'sso_linked',
      'locked',
      'inactive_soon',
      'inactive_disabled'
    )
  );

ALTER TABLE "notification_digest_items"
  DROP CONSTRAINT "notification_digest_event",
  ADD CONSTRAINT "notification_digest_event" CHECK (
    "event" IN (
      'mention',
      'reply',
      'assigned',
      'automation',
      'automation_failed',
      'webhook_disabled',
      'row_changed',
      'role_given',
      'owner_named',
      'role_ending',
      'access_review',
      'account_locked',
      'admin_access',
      'acting_as',
      'acting_as_bases',
      'password_changed',
      'factors_removed',
      'factor_added',
      'sso_linked',
      'locked',
      'inactive_soon',
      'inactive_disabled'
    )
  );

-- Whoever chose how to hear of "Automation you authored failed", or had it
-- chosen for them, keeps that choice for the notice that now is one.
INSERT INTO "notification_preferences" ("user_id", "event", "channels")
SELECT "user_id", 'automation_failed', "channels"
FROM "notification_preferences"
WHERE "event" = 'automation'
ON CONFLICT DO NOTHING;

INSERT INTO "notification_defaults" ("event", "channels")
SELECT 'automation_failed', "channels"
FROM "notification_defaults"
WHERE "event" = 'automation'
ON CONFLICT DO NOTHING;
