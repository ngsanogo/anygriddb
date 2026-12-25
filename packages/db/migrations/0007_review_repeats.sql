-- A review of who has access may start again by itself (ADR 0235): how
-- many months after its start, and the review it started again from. One
-- review at most starts again from another.
ALTER TABLE access_reviews
    ADD COLUMN repeat_months smallint,
    ADD COLUMN repeat_of uuid REFERENCES access_reviews (id) ON DELETE SET NULL,
    ADD CONSTRAINT access_reviews_repeat CHECK (repeat_months IN (1, 3, 6, 12));

CREATE UNIQUE INDEX access_reviews_repeat_of ON access_reviews (repeat_of)
    WHERE repeat_of IS NOT NULL;
