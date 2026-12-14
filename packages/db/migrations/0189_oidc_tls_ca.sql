-- ADR 0204: the private authority that signed an identity provider's
-- certificate, pasted in Administration. Verification stays on.
ALTER TABLE "instance_oidc"
  ADD COLUMN "tls_ca" text;
