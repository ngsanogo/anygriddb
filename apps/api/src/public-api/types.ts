import {
  AppError,
  ceilingOf,
  filterNote,
  invalidInputFromZod,
} from "@tableurdb/core";
import type { Binding } from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import type { KeyRing } from "../auth/key-ring.js";
import type { Bus } from "../realtime/bus.js";
import type { SessionUser } from "../auth/session.js";
import type { TokenScope } from "../auth/tokens.js";
import type { ReadBudget } from "../read-budget.js";
import { z } from "zod";

export const MAX_RECORDS = ceilingOf("api.records_per_call");

/**
 * A whole number as a query writes one: digits and nothing else. `Number`
 * also reads `0x10`, `1e3` and a padded ` 1`, which the document does not
 * call integers. A number that is one already (a tool's argument) is
 * taken as it is.
 */
function wholeNumber(bounds: { min: number; max: number; fallback: number }) {
  return z.preprocess(
    (value) =>
      typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value,
    z.number().int().min(bounds.min).max(bounds.max).default(bounds.fallback),
  );
}

/** A yes or no as a query writes one, or as a tool's argument is one. */
const yesOrNo = z.preprocess(
  (value) => (value === "true" ? true : value === "false" ? false : value),
  z.boolean().default(false),
);

/**
 * What a list of records takes in its query. The document's parameters are
 * written from it, so that it cannot say otherwise than the server reads.
 */
export const listQuerySchema = z.object({
  limit: wholeNumber({ min: 1, max: 1000, fallback: 100 }).describe(
    "Records a page",
  ),
  after: z
    .string()
    .min(1)
    .max(6_000)
    .optional()
    .describe(
      "The `next` of the page before: the list goes on from there. Send the rest of the query as it was, and no `offset`",
    ),
  offset: wholeNumber({ min: 0, max: 10_000_000, fallback: 0 }).describe(
    "Records to skip. To read every page, send `after` instead: an offset misses a record for each one deleted before it meanwhile",
  ),
  exactTotal: yesOrNo.describe(
    "Count the records of a table read whole, however many it holds. `total` is otherwise estimated past a million, and `totalEstimated` says so",
  ),
  view: z
    .uuid()
    .optional()
    .describe(
      "A view of the table: its filter and its sort apply. Name the fields you want in `fields`: every one you may read comes otherwise, those the view hides included",
    ),
  sort: z
    .string()
    .min(1)
    .max(500)
    .optional()
    .describe(
      "Comma list of fields, `-` before one for descending, such as `-due,title`",
    ),
  filter: z.string().min(1).max(20_000).optional().describe(filterNote()),
  search: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe("Words to find in the fields that hold text"),
  fields: z
    .string()
    .min(1)
    .max(5_000)
    .optional()
    .describe("Comma list of fields to return"),
  fieldKey: z
    .enum(["name", "label"])
    .default("name")
    .describe(
      "Whether `sort`, `fields` and the records answered key a field by its name or by its label; a filter takes names",
    ),
  timeZone: z
    .string()
    .max(64)
    .optional()
    .describe(
      "IANA time zone a filter's dates are read in; UTC when absent or unknown",
    ),
});

/** What a read of a table's changes takes in its query (ADR 0232). */
export const changesQuerySchema = z.object({
  since: z
    .string()
    .min(1)
    .max(300)
    .optional()
    .describe(
      "The `next` of the answer before: what changed after it is told. Absent, nothing is told and `next` is the place of now: take it, read the table whole, then ask from it",
    ),
  limit: wholeNumber({ min: 1, max: 1000, fallback: 100 }).describe(
    "Changes read a call: the records told are at most as many",
  ),
  fieldKey: listQuerySchema.shape.fieldKey,
});

/** What one record takes in its query. */
export const recordQuerySchema = listQuerySchema.pick({ fieldKey: true });

/**
 * What a query says. A parameter it does not take is refused, as a body's
 * and a tool's are: left aside, a filter misspelt answers every record.
 * The refusal lists what is taken, and repeats nothing of what was sent.
 */
export function readQuery<Schema extends z.ZodObject>(
  schema: Schema,
  value: unknown,
): z.output<Schema> {
  const parsed = schema.strict().safeParse(value);
  if (parsed.success) return parsed.data as z.output<Schema>;
  if (parsed.error.issues[0]?.code === "unrecognized_keys") {
    const taken = Object.keys(schema.shape).join(", ");
    throw new AppError(
      "invalid_query",
      taken === "" ? "it takes no parameter" : `the parameters are ${taken}`,
    );
  }
  throw invalidInputFromZod(parsed.error, "invalid_query");
}

export type PublicApiDeps = {
  db: Database;
  bus: Bus;
  publicUrl: string;
  /** Seals the text a list gives for its next page. */
  keys: KeyRing;
  log: (error: unknown, message: string) => void;
};

/** Who calls: a person, and the token's scope when a token was used. */
export type Actor = {
  user: SessionUser;
  bindings: Binding[];
  scope?: TokenScope;
  /** A script, which may send what it reads anywhere, as a token may. */
  takesOut?: boolean;
  /** What this request may hold of the rows it reads (ADR 0110). */
  readBudget?: ReadBudget;
};
