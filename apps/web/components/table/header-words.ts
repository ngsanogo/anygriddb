import { useLingui } from "@lingui/react/macro";

/** Why a header of a call is refused, under its line, for an automation and a webhook alike. */
export function useHeaderWords(): Record<
  "name" | "reserved" | "twice",
  string
> {
  const { t } = useLingui();
  return {
    name: t`A header's name holds only letters without accents, digits and dashes, such as X-Team.`,
    reserved: t`The instance sets this header itself: remove it, or give another name.`,
    twice: t`This header is already given above: keep one of the two.`,
  };
}
