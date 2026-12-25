import { REVIEW_REPEATS, type ReviewRepeat } from "@tableurdb/core";
import { Select } from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";

/**
 * The pace a list's value names (ADR 0235): how many months after its
 * start a review starts again, or none for a review started by hand.
 */
export function repeatOf(value: string): ReviewRepeat | null {
  return REVIEW_REPEATS.find((months) => String(months) === value) ?? null;
}

/** A pace, as an administrator reads it. */
function useRepeatLabel() {
  const { t } = useLingui();
  return (months: number | null): string => {
    switch (months) {
      case 1:
        return t`Every month`;
      case 3:
        return t`Every three months`;
      case 6:
        return t`Every six months`;
      case 12:
        return t`Every year`;
      default:
        return t`Never: started by hand`;
    }
  };
}

/** The choice of a review's pace. */
export function RepeatChoice(props: {
  id?: string;
  "aria-label"?: string;
  className?: string;
  disabled?: boolean;
  value: number | null;
  onChange: (months: ReviewRepeat | null) => void;
}) {
  const label = useRepeatLabel();
  return (
    <Select
      id={props.id}
      aria-label={props["aria-label"]}
      className={props.className}
      disabled={props.disabled}
      value={props.value === null ? "" : String(props.value)}
      onChange={(event) => props.onChange(repeatOf(event.target.value))}
    >
      <option value="">{label(null)}</option>
      {REVIEW_REPEATS.map((months) => (
        <option key={months} value={months}>
          {label(months)}
        </option>
      ))}
    </Select>
  );
}
