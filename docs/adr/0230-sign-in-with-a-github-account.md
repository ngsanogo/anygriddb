# 0230 — Sign-in with a GitHub account

- Status: Accepted (extends 0053, 0114)
- Date: 2026-12-24

## Context

Single sign-on takes an OpenID Connect provider or a SAML one. Many teams have
neither, and all have an account at GitHub. GitHub speaks OAuth 2 for people and
not OpenID Connect: it gives no signed statement of who signed in, so the OIDC
form cannot be pointed at it.

## Decision

- **A third provider beside OIDC and SAML**, through the same steps as they are
  (ADR 0114): the state held to the browser that began, the account's own factor
  before a first binding, a session that remembers its provider, "Single sign-on
  only", the sign-in trail.
- **Who signed in is asked of GitHub's API**, with a token obtained from the
  code, its PKCE proof and the application's secret. The token reads and cannot
  write; it is used for that sign-in and never kept.
- **An account is its number.** Its name can change, and be taken by someone
  else. A first sign-in reaches an account by its main address alone, once
  GitHub says it is verified.
- **An organization may be asked**, at every sign-in, bound account or not. It
  is kept by its number too: another one that takes a name it gave up lets
  nobody in. Whatever hides a membership refuses it: an invitation not accepted,
  an application the organization did not approve, a permission not given.
- **Saving proves**: GitHub is asked whether it knows the application by this
  secret, and the organization's number.
- **Set in Administration alone.** The environment holds what an instance needs
  before anyone can sign in; this is set by someone who has.

## Rejected

- **A form for any OAuth 2 server.** Each has its own way to say who signed in
  and whether an address is verified: a form of addresses and paths moves that
  judgement to whoever fills it, where a mistake opens accounts.
- **Teams of an organization**, or roles drawn from them. Groups come by SCIM or
  by hand; a second source of roles would need its own answer to what happens
  when it changes.
- **GitHub Enterprise Server**, whose addresses differ, until someone asks: it
  can sit behind an OpenID Connect provider meanwhile.

## Consequences

- GitHub does not say when someone leaves an organization: they stop coming in at
  their next sign-in, and a session already open lasts until it ends.
- An organization that changes its name is saved again here.
- The instance reaches `github.com` and `api.github.com` at each such sign-in.
