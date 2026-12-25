-- A change to a row that one person proposes and another applies (ADR 0237):
-- the values by field, a note, then the answer. Nothing of it is in the row
-- until someone who may write the row accepts it.
CREATE TABLE row_proposals (
    id uuid DEFAULT tableurdb_uuidv7() NOT NULL,
    table_id uuid NOT NULL,
    row_id text NOT NULL,
    proposed_by uuid NOT NULL,
    field_values jsonb NOT NULL,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    decision text,
    decided_by uuid,
    decided_at timestamp with time zone,
    answer text,
    CONSTRAINT row_proposals_pkey PRIMARY KEY (id),
    CONSTRAINT row_proposals_table_id_fkey FOREIGN KEY (table_id) REFERENCES data_tables(id) ON DELETE CASCADE,
    CONSTRAINT row_proposals_proposed_by_fkey FOREIGN KEY (proposed_by) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT row_proposals_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT row_proposals_values CHECK (jsonb_typeof(field_values) = 'object'),
    CONSTRAINT row_proposals_decision CHECK (decision IN ('accepted', 'declined', 'withdrawn')),
    CONSTRAINT row_proposals_decided CHECK ((decision IS NULL) = (decided_at IS NULL))
);
CREATE INDEX row_proposals_row ON row_proposals USING btree (table_id, row_id, created_at DESC, id DESC);
CREATE INDEX row_proposals_proposed_by ON row_proposals USING btree (proposed_by);
CREATE INDEX row_proposals_decided_by ON row_proposals USING btree (decided_by) WHERE decided_by IS NOT NULL;

-- What a person is told of it: that a change waits for them, then how it
-- was answered. One more kind in the bell, one more event to choose.
ALTER TYPE notification_kind ADD VALUE 'proposal';

ALTER TABLE notification_defaults
    DROP CONSTRAINT notification_defaults_event,
    ADD CONSTRAINT notification_defaults_event CHECK (event = ANY (ARRAY[
        'mention', 'reply', 'assigned', 'automation', 'automation_failed',
        'webhook_disabled', 'row_changed', 'proposal', 'role_given',
        'owner_named', 'role_ending', 'access_review', 'account_locked',
        'admin_access', 'acting_as', 'acting_as_bases', 'password_changed',
        'factors_removed', 'factor_added', 'sso_linked', 'locked',
        'inactive_soon', 'inactive_disabled'
    ]));

ALTER TABLE notification_digest_items
    DROP CONSTRAINT notification_digest_event,
    ADD CONSTRAINT notification_digest_event CHECK (event = ANY (ARRAY[
        'mention', 'reply', 'assigned', 'automation', 'automation_failed',
        'webhook_disabled', 'row_changed', 'proposal', 'role_given',
        'owner_named', 'role_ending', 'access_review', 'account_locked',
        'admin_access', 'acting_as', 'acting_as_bases', 'password_changed',
        'factors_removed', 'factor_added', 'sso_linked', 'locked',
        'inactive_soon', 'inactive_disabled'
    ]));

ALTER TABLE notification_preferences
    DROP CONSTRAINT notification_preferences_event,
    ADD CONSTRAINT notification_preferences_event CHECK (event = ANY (ARRAY[
        'mention', 'reply', 'assigned', 'automation', 'automation_failed',
        'webhook_disabled', 'row_changed', 'proposal', 'role_given',
        'owner_named', 'role_ending', 'access_review', 'account_locked',
        'admin_access', 'acting_as', 'acting_as_bases', 'password_changed',
        'factors_removed', 'factor_added', 'sso_linked', 'locked',
        'inactive_soon', 'inactive_disabled'
    ]));
