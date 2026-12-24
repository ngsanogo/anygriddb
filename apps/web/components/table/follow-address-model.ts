import type { ImportFileAction } from "@tableurdb/core";

export type Every = "hour" | "day" | "week";

type Fields = ImportFileAction["fields"];

/**
 * The field rows are found by, before the person says: that of the column
 * the import found them by, else none, which they must choose.
 */
export function followKey(fields: Fields, header: string | undefined): string {
  return fields.find((field) => field.header === header)?.column ?? "";
}

const two = (value: number) => String(value).padStart(2, "0");

/**
 * The automation that follows an address: it reads it at the minute it was
 * made, so that every table's do not all read at the same one.
 */
export function followedAutomation(input: {
  name: (host: string) => string;
  address: { url: string; sheet?: string };
  fields: Fields;
  key: string;
  reading: Pick<
    ImportFileAction,
    "addOptions" | "decimalMark" | "dayOrder" | "locale" | "stripTextGuard"
  >;
  /** What becomes of a row gone from the file. */
  gone: "stay" | "trash";
  every: Every;
  now: Date;
  timeZone: string;
}) {
  const { address, every, now, timeZone } = input;
  const host = new URL(address.url.replace(/^webcals?:/i, "https:")).hostname;
  return {
    name: input.name(host).slice(0, 100),
    enabled: true,
    trigger: {
      type: "schedule" as const,
      every,
      at: `${two(now.getHours())}:${two(now.getMinutes())}`,
      ...(every === "week" ? { weekday: now.getDay() } : {}),
      timeZone,
    },
    actions: [
      {
        type: "import_file" as const,
        url: address.url,
        fields: input.fields,
        key: input.key,
        ...(address.sheet === undefined ? {} : { sheet: address.sheet }),
        ...(input.gone === "trash" ? { gone: "trash" as const } : {}),
        ...input.reading,
        timeZone,
      },
    ],
  };
}
