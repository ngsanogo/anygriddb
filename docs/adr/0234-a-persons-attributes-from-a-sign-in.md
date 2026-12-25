# 0234 — A person's attributes from a sign-in

- Status: Accepted
- Date: 2026-12-25
- Amends: [0142](0142-a-persons-attributes-in-a-rule.md), whose "not now"
  left the claims of OIDC and SAML at sign-in
- Relates to: 0038 (SCIM), 0143 (a change of someone's attributes is told),
  0164 (addresses a provider does not prove), 0230 (sign-in with GitHub)

## Context

A row rule names an attribute of its reader, "Ward is the reader's ward", and
each account holds its values (0142). They are set by hand on the account's
page, or sent by the identity provider when it provisions accounts, for an
attribute bound to a field of SCIM's enterprise extension.

Many instances sign people in through their provider and provision nothing:
SCIM asks a paid tier of some providers, and a small directory has none. Their
provider still says each person's department at every sign-in, in the ID token
or the assertion. Those instances set every value by hand, and set it again
when someone moves.

0142 left it because claims "vary by provider and need a mapping of their own".
The mapping is one name per attribute.

## Decision

An attribute of the catalogue may be bound to **a claim of the sign-in**: in
Administration › People › Attributes, "A claim at sign-in" among its sources,
then the claim's name as the provider sends it (`department`,
`https://example.org/claims/ward`).

- **Read at each sign-in through OpenID Connect or SAML.** The ID token's claim
  of that name, or the assertion's attribute of that name: a text, a number, or
  a list of them. Each value is kept once, trimmed, in one order, twenty at
  most; one longer than 200 characters is left out, never cut, since half a
  value is another value. Anything else under that name (an object, a yes or
  no) says nothing. Only the ID token is read, which the provider signs: not
  the UserInfo endpoint.
- **The account takes what the provider says now.** A claim the provider no
  longer sends takes the value away, as a field SCIM stops sending does. A rule
  that names the attribute then keeps no row for that reader (0142): a provider
  that says less narrows.
- **One source for an attribute:** a field of SCIM, a claim, or neither. Both
  would have the account's values change with whichever spoke last.
- **The provider's to change.** For an account a provider signs in, an
  attribute bound to a claim is refused a value set by hand
  (`attribute_provisioned`), as SCIM's are for an account it provisions; the
  account's page shows the value and where it comes from. An account that signs
  in with a password takes its value by hand.
- **Only once the account is the provider's.** A first sign-in that reaches,
  by its address alone, an account that keeps a factor of its own binds nothing
  until that factor is proved (0164): it sets nothing either. The values come
  with the next sign-in.
- **Not GitHub's sign-in** (0230), which says who someone is on a public
  service and nothing of their place in the organisation.
- **Written by the sign-in, in the account's name,** on the change trail, only
  when a value changes; open pages ask their rights again, as for any change of
  values. Nobody is told (0143): the provider's values are its own.

## Rejected

- **A path into a claim** (`realm_access.roles`, an expression). A second
  language to write and to refuse, for what a provider's own mapping already
  does: every provider that sends claims lets its administrator send one under
  a name of their choice.
- **Reading the claim only when an account is made.** A person who moves would
  keep their first ward for good, and whoever gives access would correct by
  hand what the provider knows.
- **Keeping the value when the claim is missing.** Nothing would then take a
  ward away from someone who left it; and a provider whose mapping breaks would
  leave everyone where they were, with nothing to show for it.
- **Roles or groups from claims.** A role is given here, where its base's
  owners are told (0128); groups come by SCIM (0070). An attribute decides
  which rows of a table someone already reaches.

## Consequences

- One migration: a column for the claim's name on the catalogue, and a
  constraint that keeps an attribute to one source.
- Binding an attribute to a claim hands it to the provider for every account it
  signs in: a value set by hand before is replaced, or taken away, at that
  account's next sign-in. A session already open keeps its rights until then.
- Whoever can change what the provider sends decides which rows people read
  through such a rule, as whoever provisions by SCIM already does.
- The administration API and SCIM are unchanged: an attribute bound to a claim
  is listed with it, and SCIM's fields go on filling those bound to them.
