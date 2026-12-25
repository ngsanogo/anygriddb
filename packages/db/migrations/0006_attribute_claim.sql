-- An attribute of a person bound to what the identity provider says of them
-- when it signs them in (ADR 0234): the claim of an OpenID Connect ID token,
-- or the attribute of a SAML assertion, by its name. An attribute has one
-- source at most: this, a field of SCIM's enterprise extension, or neither.
ALTER TABLE person_attributes
    ADD COLUMN claim text,
    ADD CONSTRAINT person_attributes_claim CHECK (claim ~ '^[\x21-\x7e]{1,200}$'),
    ADD CONSTRAINT person_attributes_one_source CHECK (scim_field IS NULL OR claim IS NULL);
