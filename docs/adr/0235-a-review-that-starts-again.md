# 0235 — A review that starts again

- Status: Accepted
- Date: 2026-12-25
- Amends: [0150](0150-a-review-of-who-has-access.md), whose "not now" left a
  review that starts again by itself every quarter
- Relates to: 0073 (the proof), 0123 (person events), 0146 to 0148 (roles
  that end)

## Context

A review of who has access is started by an administrator, answered by
whoever could change each role, closed, and kept as evidence (0150). Where
such reviews are asked for, they are asked for at an interval: each quarter,
each half year. Nothing here remembered that: an administrator who forgot a
quarter had no review to show for it, and the instance said nothing.

## Decision

A review may **start again by itself**: "Starts again", in the dialog that
starts it and on its page, every month, every three months, every six months
or every year.

- **So many months after its start, by the calendar,** the hourly pass starts
  the next: the same name, the same bases, the roles of Administration or not,
  as many days to answer as the first had, the same pace. Its lines are the
  roles held then, as for any review (0150, 2).
- **In nobody's name.** The review says that it started by itself. Whoever has
  lines to answer is told as for a review started by hand, the administrator
  who set the pace among them.
- **The review before is closed then, if it is still open,** by nobody, and
  where each of its roles stood is kept with its line. Nobody answers one role
  in two reviews, and a review left open does not stay so for good. A line
  nobody answered stays "not reviewed": that is what the evidence says.
- **The pace is the latest review's.** Each review keeps the one it started
  again from. An administrator changes the pace, or ends it, on the latest,
  with the proof (0073); on one that has started again it is refused
  (`review_repeated`).
- **A base that is gone is left out.** A review whose every base is gone, and
  that covers nothing else, no longer starts again; one that also covers
  Administration keeps to those roles.
- **When there is nothing to review** at that time (no role in what it
  covers), nothing is kept and the pass asks again at its next turn.
- **When it cannot start** (more roles than a review holds, `review.lines`),
  the pass fails as any of its steps does: it is logged, the monitor of its
  schedule is told when one is set, and it asks again at its next turn. The
  review before stays as it is.

## Rejected

- **A schedule kept apart from the reviews** (a setting of the instance, a
  table of schedules). One more thing to list, change and audit, for what a
  review already says of itself: what it covers and how long it leaves.
- **Starting the next when the one before is closed.** A review nobody closes
  would never start again, which is the case the pace is there for.
- **Leaving the one before open beside the next.** The same role would wait
  for an answer in two places, and the count of what is left to answer would
  grow without end.
- **A new name for each** ("Quarterly, 2027-03"). Whoever names a review
  chooses what fits each time; each review's page says the day it started.
- **Starting in the name of whoever set the pace.** They may have left, and
  they did not start it.

## Consequences

- One migration: the pace and the review before, on a review.
- A review that starts again by itself has no starter: what reads who started
  a review already takes an account that is gone.
- The CSV of a review is unchanged; each review of a series is exported by
  itself.
- The evidence of a quarter exists whether or not someone remembered it; what
  was answered in it is still people's to do.
