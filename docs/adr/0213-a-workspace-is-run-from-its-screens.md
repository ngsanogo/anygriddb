# 0213 — A workspace is run, left and deleted from its screens

- Status: Accepted
- Date: 2026-12-19
- Amends: 0209 (who runs a workspace, and how one is left and deleted)

## Context

0209 put bases in workspaces and left gaps in their life. Whoever alone
owned a workspace could not have their account erased. The one found to
replace them was the earliest member, who may have been a viewer of one
base. A base handed over by an administrator left its workspace behind. A
base could be moved and an empty workspace kept, but from no screen. A
deleted workspace was marked and kept, and nothing gave it back.

## Decision

- **Who holds the bases runs the workspace.** When nobody active owns it
  any more, whoever comes to own one of its bases owns it too. When its
  only owner's account is erased, it goes to the earliest active owner of
  one of its bases, never to a member for being there first. With no such
  person it waits for whoever an administrator gives its bases to; holding
  no base at all, it is deleted.
- **A workspace never holds an erasure back.** A disabled account does not
  count among its owners.
- **A base keeps an owner, whatever a team does.** Taking someone out of a
  team or a workspace, deleting a team and moving a base are refused when
  a base would be left with no active owner, as they are for a group.
- **Workspaces are a person's affair.** An API token neither reads nor
  changes them, whatever its scope (0151). An administrator acting as
  someone reads that person's and changes none.
- **Deleting is final.** A workspace that holds no base, the trash
  included, is deleted with its teams. There is nothing in it to restore.
- **A base made from another goes where that one is.** A copy and a
  restored base go into the original's workspace when their maker is in
  it. An import goes into the workspace its maker names.
- **Moving a base** is for an owner of it who owns the other workspace
  too. The teams of the one it leaves lose their roles on it; everyone
  with a role of their own joins the other.
- **Who joins a team is told** to the owners of the bases it reaches, as
  for a group.

## Consequences

- An upgrade deletes for good the workspaces already marked deleted. One
  that holds a base all the same comes back.
- The navigation and the home page list a workspace its owner has left
  empty, and link to its page only for whoever is in it.

## Rejected

- **A trash for workspaces.** It would hold a name and a list of teams
  that give no role, since no base is left for them to reach.
- **Naming the heir at the time of erasure.** It is one more question
  about a workspace whose bases already answer it.
