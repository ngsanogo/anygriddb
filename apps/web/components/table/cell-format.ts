import type { FormatStyle } from "@tableurdb/core";
import { cn } from "@tableurdb/ui";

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
