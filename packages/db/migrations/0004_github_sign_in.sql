-- Sign-in with a GitHub account (ADR 0230): the application registered there,
-- and the organization its people must belong to, if one is asked. It is known
-- by its number: a name given up at GitHub may be taken by someone else.
CREATE TABLE instance_github (
    id boolean DEFAULT true NOT NULL,
    client_id text NOT NULL,
    client_secret_ciphertext bytea NOT NULL,
    client_secret_nonce bytea NOT NULL,
    organization text,
    organization_id bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    CONSTRAINT instance_github_pkey PRIMARY KEY (id),
    CONSTRAINT instance_github_id_check CHECK (id),
    CONSTRAINT instance_github_client_id_check CHECK (length(client_id) BETWEEN 1 AND 100),
    CONSTRAINT instance_github_organization_whole CHECK ((organization IS NULL) = (organization_id IS NULL)),
    CONSTRAINT instance_github_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);

ALTER TABLE login_challenges
    DROP CONSTRAINT login_challenges_sign_on_check,
    ADD CONSTRAINT login_challenges_sign_on_check CHECK (sign_on IN ('oidc', 'saml', 'github'));
ALTER TABLE sessions
    DROP CONSTRAINT sessions_sign_on_check,
    ADD CONSTRAINT sessions_sign_on_check CHECK (sign_on IN ('oidc', 'saml', 'github'));
ALTER TABLE sso_identities
    DROP CONSTRAINT sso_identities_provider_check,
    ADD CONSTRAINT sso_identities_provider_check CHECK (provider IN ('oidc', 'saml', 'github'));
