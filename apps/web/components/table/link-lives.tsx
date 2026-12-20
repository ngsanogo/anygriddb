import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "../../lib/trpc";

const DAYS = [1, 7, 30, 90] as const;

/**
 * How long a public link may live, for its list: the instance's longest,
 * which is what a link gets when nothing is chosen, then shorter ones.
 */
export function LinkLives() {
  const { t } = useLingui();
  const api = useTRPC();
  const instance = useQuery(api.auth.instance.queryOptions());
  const longest = instance.data?.tokenMaxDays;
  const days = (count: number) =>
    plural(count, { one: "# day", other: "# days" });
  return (
    <>
      <option value="">
        {longest === undefined
          ? t`Longest allowed`
          : t`Longest allowed (${{ life: days(longest) }})`}
      </option>
      {DAYS.filter((count) => longest === undefined || count < longest).map(
        (count) => (
          <option key={count} value={count}>
            {days(count)}
          </option>
        ),
      )}
    </>
  );
}
