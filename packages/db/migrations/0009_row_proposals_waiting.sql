-- A table's proposals that wait, the oldest first (ADR 0238): read from the
-- ones not answered alone, however many were answered before them.
CREATE INDEX row_proposals_waiting ON row_proposals USING btree (table_id, id) WHERE decision IS NULL;
