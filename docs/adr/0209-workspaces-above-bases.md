# 0209 — Workspaces above bases

- Status: Accepted
- Date: 2026-12-17

## Context

Bases were the top of membership. An account that owns several bases had
no place to gather them, and a group was either for the whole instance or
for no one in particular. A link from a row in one base to a row in
another is a different question: it needs a check on every read, and one
missed check leaks one base into another.

## Decision

- **A workspace holds bases.** It has owners and members. An owner manages
  the workspace. A member may create a base in it when they choose it.
  Neither role, by itself, opens a base: a base is still reached only by
  an attribution.
- **An upgrade keeps every base and every role.** Bases that share an
  earliest owner go into one workspace, named after that owner's oldest
  base. A base with no account on it gets a workspace of its own. People
  with a role on a base become members; live owners of such a base own the
  workspace.
- **A team is a group of one workspace.** It can be given a role only on a
  base of that workspace. Instance groups stay without a workspace, and
  keep a unique name among themselves.
- **A new base** goes into the workspace its maker names, or into the only
  workspace they own, or into a new one named after the base when they own
  none. Owning more than one and naming none is refused.
- **Cross-base links are not built.** A workspace does not make a row in
  one base readable from another.

## Consequences

- The home and the sidebar group bases by workspace.
- Deleting a workspace is refused while any base, including one in the
  trash, still belongs to it.
- A workspace keeps at least one owner.

## Rejected

- **One workspace for the whole instance.** Every base owner would then
  manage everyone else's bases.
- **One workspace per base.** The sidebar would repeat each base's name
  and nothing would be gathered.
- **Membership that opens every base in the workspace.** One forgotten
  check would publish a base to people who were only invited to another.
