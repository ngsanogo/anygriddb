import { getLocalTimeZone } from "@tableurdb/ui";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useErrorText } from "../../lib/errors";
import { unreadable } from "../../lib/failed-reads";
import { useWhen } from "../../lib/i18n";
import { trpc, useTRPC } from "../../lib/trpc";
import { lastDayOf } from "../settings/role-end";
import { LoadFailed } from "../shell/load-failed";
import { NotebookPage, NotebookWait } from "../shell/notebook-page";
import {
  answerInput,
  LinePager,
  ReviewLines,
  type ReviewShow,
  sendAnswer,
  ShowChoice,
  useLinePages,
} from "./review-lines";
import { sayAndReport } from "../../lib/act";

/**
 * A review as whoever manages a base's members answers it (ADR 0150, 3):
 * the roles on their bases they could give, never their own, each kept
 * or removed by the review's last day.
 */
export function ManagedReviewPage({ reviewId }: { reviewId: string }) {
  const { t } = useLingui();
  const api = useTRPC();
  const queryClient = useQueryClient();
  const when = useWhen();
  const errorText = useErrorText();
  const [show, setShow] = useState<ReviewShow>("to_answer");
  const pages = useLinePages();
  const review = useQuery({
    ...api.reviews.get.queryOptions({
      reviewId,
      show,
      after: pages.after,
      limit: 100,
    }),
    placeholderData: (previous) => previous,
  });
  if (unreadable(review)) {
    return <LoadFailed error={review.error} />;
  }
  if (!review.data) {
    return <NotebookWait />;
  }
  const data = review.data;
  const zone = getLocalTimeZone();
  const day = when.day(lastDayOf(data.review.dueAt, zone).toDate(zone));
  const left = data.toAnswer;
  return (
    <div className="flex-1 overflow-y-auto">
      <NotebookPage
        title={data.review.name}
        description={
          data.review.closed
            ? t`This access review is closed: nothing is answered after.`
            : t`An access review asks you to keep or remove each role on the bases whose members you manage, by ${{ day }}. Your own role is reviewed by someone else.`
        }
      >
        {data.review.closed ? null : (
          <p className="mt-4 text-sm">
            {plural(left, {
              one: "# role left to answer",
              other: "# roles left to answer",
            })}
          </p>
        )}
        <section
          aria-label={t`Roles to review`}
          className="mt-6 flex flex-col gap-3"
        >
          <ShowChoice
            show={show}
            onShow={(next) => {
              setShow(next);
              pages.reset();
            }}
          />
          <ReviewLines
            lines={data.lines}
            answering={!data.review.closed}
            empty={
              show === "to_answer"
                ? t`Nothing left to answer.`
                : t`No role here.`
            }
            onAnswer={async (line, answer, note) => {
              await sendAnswer(
                () =>
                  trpc.reviews.answer.mutate(answerInput(line, answer, note)),
                answer,
                (cause) => sayAndReport(cause, errorText),
              );
              await Promise.all([
                queryClient.invalidateQueries({
                  queryKey: api.reviews.get.queryKey(),
                }),
                queryClient.invalidateQueries({
                  queryKey: api.reviews.mine.queryKey(),
                }),
              ]);
            }}
          />
          <LinePager pages={pages} next={data.next} />
        </section>
      </NotebookPage>
    </div>
  );
}
