-- An alert while indexes of sorted views wait for the tables' owner
-- (ADR 0195): only that role builds a large table's beside the writes.
ALTER TABLE "instance_alerts" DROP CONSTRAINT "instance_alerts_kind_check";--> statement-breakpoint
ALTER TABLE "instance_alerts" ADD CONSTRAINT "instance_alerts_kind_check" CHECK (
  "kind" IN (
    'backup_late',
    'backup_failed',
    'storage_full',
    'certificate_expiring',
    'source_unreachable',
    'failures',
    'indexes_waiting'
  )
);--> statement-breakpoint
ALTER TABLE "alert_optouts" DROP CONSTRAINT "alert_optouts_kind_check";--> statement-breakpoint
ALTER TABLE "alert_optouts" ADD CONSTRAINT "alert_optouts_kind_check" CHECK (
  "kind" IN (
    'backup_late',
    'backup_failed',
    'storage_full',
    'certificate_expiring',
    'source_unreachable',
    'failures',
    'indexes_waiting'
  )
);
