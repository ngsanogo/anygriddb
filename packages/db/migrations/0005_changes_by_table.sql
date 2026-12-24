-- A table's changes read from a place, in the order their transactions were
-- numbered (ADR 0232): the index a program's "what changed since" is
-- answered from. Only what names a row: the catalog's events are left out.
CREATE INDEX audit_events_table_changes ON audit_events USING btree (table_id, xact_id, id)
    WHERE (record_id IS NOT NULL AND xact_id IS NOT NULL);
