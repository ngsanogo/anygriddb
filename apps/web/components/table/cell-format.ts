import {
  FORMAT_SIZES,
  OPTION_COLORS,
  type FormatStyle,
  type OptionColor,
} from "@anygriddb/core";
import { cn } from "@anygriddb/ui";

/** Classes a format rule paints on a value. */
export function formatClass(style: FormatStyle | undefined): string {
  if (!style) return "";
  return cn(
    style.fill && `opt-${style.fill}`,
    style.bold && "font-semibold",
    style.italic && "italic",
    style.size === "small" && "text-xs",
    style.size === "large" && "text-base",
  );
}

/** The style a public link attached to a row, if the cell has one. */
export function sharedFormat(
  row: Record<string, unknown>,
  column: string,
): FormatStyle | undefined {
  const painted = row.ag_format;
  if (!painted || typeof painted !== "object") return undefined;
  return readStyle((painted as Record<string, unknown>)[column]);
}

function readStyle(value: unknown): FormatStyle | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const style: {
    fill?: OptionColor;
    bold?: true;
    italic?: true;
    size?: (typeof FORMAT_SIZES)[number];
  } = {};
  if (
    typeof raw.fill === "string" &&
    (OPTION_COLORS as readonly string[]).includes(raw.fill)
  ) {
    style.fill = raw.fill as OptionColor;
  }
  if (raw.bold === true) style.bold = true;
  if (raw.italic === true) style.italic = true;
  if (
    typeof raw.size === "string" &&
    (FORMAT_SIZES as readonly string[]).includes(raw.size)
  ) {
    style.size = raw.size as (typeof FORMAT_SIZES)[number];
  }
  return style.fill !== undefined ||
    style.bold === true ||
    style.italic === true ||
    style.size !== undefined
    ? style
    : undefined;
}
