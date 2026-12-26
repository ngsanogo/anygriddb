/**
 * Who is told of a review of who has access (ADR 0150, 5): whoever has
 * lines of it to answer, when it starts and three days before its last
 * day, once each time. Those who manage a base's members answer on the
 * review's own page, administrators in Administration (`access_review`).
 */
import { trimEndRun } from "@tableurdb/core";
import { accessReviewMail, type AccessReviewNotice } from "../mail-i18n.js";
import {
  deliverPersonNotices,
  type DeliverDeps,
  type PersonNotice,
} from "../notify/deliver-person.js";
import {
  administratorsToTell,
  REMINDER_LEAD_MS,
  reviewsToStartAgain,
  startReviewAgain,
  whoAnswers,
} from "./access-reviews.js";

type Told = { id: string; name: string; dueAt: Date };

async function tell(
  deps: DeliverDeps,
  review: Told,
  when: AccessReviewNotice["when"],
  but: string | null,
): Promise<number> {
  const [{ managers, toAnswer, alone }, admins] = await Promise.all([
    whoAnswers(deps.db, review.id),
    administratorsToTell(deps.db, but),
  ]);
  const origin = trimEndRun(deps.webOrigin, "/");
  const notices: PersonNotice[] = [];
  const add = (userId: string, count: number, to: AccessReviewNotice["to"]) => {
    const link =
      to === "manager"
        ? `${origin}/reviews/${review.id}`
        : `${origin}/admin/people/reviews/${review.id}`;
    notices.push({
      userId,
      event: "access_review",
      bellKind: "access_review",
      data: {
        reviewId: review.id,
        review: review.name,
        dueAt: review.dueAt.toISOString(),
        count: String(count),
        when,
        to,
        ...(to === "administrator" ? { alone: String(alone.length) } : {}),
      },
      link,
      mail: (voice) =>
        accessReviewMail(voice, {
          review: review.name,
          dueAt: review.dueAt,
          count,
          link,
          when,
          to,
          alone: to === "administrator" ? alone.length : 0,
        }),
    });
  };
  // An administrator answers every line in Administration: told once,
  // there, even when they also manage a base.
  const administrators = new Set(admins);
  for (const [userId, count] of managers) {
    if (userId !== but && !administrators.has(userId)) {
      add(userId, count, "manager");
    }
  }
  if (toAnswer > 0) {
    for (const userId of admins) add(userId, toAnswer, "administrator");
  }
  await deliverPersonNotices(deps, notices);
  return notices.length;
}

/**
 * Tells of a review just started, all but whoever started it: everyone,
 * of one that started again by itself. A failure to tell is logged, never
 * thrown: the review is already started.
 */
export async function tellReviewStarted(
  deps: DeliverDeps,
  review: Told,
  startedBy: string | null,
): Promise<number> {
  try {
    return await tell(deps, review, "started", startedBy);
  } catch (error) {
    deps.log(error, "access review notice failed");
    return 0;
  }
}

/**
 * Tells again of the open reviews whose last day comes within three
 * days, each once: the pass notes it before it tells, so a notice that
 * failed on its way is not sent twice. Returns how many reviews.
 */
export async function remindReviews(
  deps: DeliverDeps,
  now: Date = new Date(),
): Promise<number> {
  const due = await deps.db
    .updateTable("accessReviews")
    .set({ remindedAt: now })
    .where("closedAt", "is", null)
    .where("remindedAt", "is", null)
    .where("dueAt", ">", now)
    .where("dueAt", "<=", new Date(now.getTime() + REMINDER_LEAD_MS))
    .returning(["id", "name", "dueAt"])
    .execute();
  for (const review of due) {
    try {
      await tell(deps, review, "reminder", null);
    } catch (error) {
      deps.log(error, "access review reminder failed");
    }
  }
  return due.length;
}

/**
 * Starts again the reviews whose time has come (ADR 0235), each told as
 * one started by hand is. One that cannot start (more roles than a review
 * holds) is logged and leaves the others to start; the pass then fails, as
 * for any of its steps, and asks again at its next turn.
 * Returns how many started.
 */
export async function startReviewsAgain(
  deps: DeliverDeps,
  now: Date = new Date(),
): Promise<number> {
  let started = 0;
  let failed = 0;
  for (const reviewId of await reviewsToStartAgain(deps.db, now)) {
    try {
      const review = await startReviewAgain(deps.db, reviewId, now);
      if (!review) continue;
      started += 1;
      await tellReviewStarted(deps, review, null);
    } catch (error) {
      deps.log(error, "access review not started again");
      failed += 1;
    }
  }
  if (failed > 0) {
    throw new Error(`Access reviews not started again: ${String(failed)}`);
  }
  return started;
}
