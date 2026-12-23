import type { FilterKind } from "./filter";
import { isRelationType, isWritableType, type FieldType } from "./field-types";
import { INSTANT_ZONE } from "./iso-date";

/**
 * What a client is told of a field's value: its JSON schema in the API's
 * document and, for a field it writes, a value it takes, which the API's
 * page shows. One entry per field type, so that the two cannot disagree.
 */

/** A field as the API describes it. */
export type ApiField = {
  fieldType: FieldType;
  /** The kind it reads as, which types a computed field. */
  kind: FilterKind;
  /** The names of its options, for a list. */
  options?: readonly string[];
  /** Whether its table is a client's, whose records are named by their key. */
  external?: boolean;
};

type JsonSchema = Record<string, unknown>;

type ApiValue = {
  /**
   * What a read gives, in OpenAPI terms, before its description. It says no
   * more than what stays true when the field's settings change: a program
   * written from the document holds every answer to it, and would refuse the
   * records of a list that gained an option since.
   */
  reads: (field: ApiField) => JsonSchema;
  /** What a write takes, where it is another thing or held closer. */
  writes?: (field: ApiField) => JsonSchema;
  /** What a client must know to write it, beyond its schema. */
  note?: string;
  /**
   * A value a client writes, `text` standing for any text in the reader's
   * language; none for a field nobody writes.
   */
  example?: (field: ApiField, text: string) => unknown;
};

/**
 * Exact numbers travel as decimal text (ADR 0023): a JSON number would
 * round through a float. Writes accept either form, but an integer past
 * 2^53 has already been rounded as a JSON number, and is refused.
 */
const EXACT_NUMBER: JsonSchema = {
  type: "string",
  format: "decimal",
  pattern: "^-?\\d+(\\.\\d+)?$",
};

const STRING: JsonSchema = { type: "string" };
const NUMBER: JsonSchema = { type: "number" };
const BOOLEAN: JsonSchema = { type: "boolean" };
const INSTANT: JsonSchema = { type: "string", format: "date-time" };
/**
 * RFC 3339, held to a zone the database keeps (`INSTANT_ZONE`). The pattern
 * reads the text from its start: JSON Schema looks for a match anywhere, and
 * the clients some generators write look for one at the start alone.
 */
const ZONED_INSTANT: JsonSchema = {
  ...INSTANT,
  pattern: `^.+${INSTANT_ZONE}`,
};
const ACCOUNT: JsonSchema = { type: "string", format: "uuid" };

/** A field typed by what it reads as: a formula's result, a text. */
function byKind({ kind }: ApiField): JsonSchema {
  if (kind === "number") return EXACT_NUMBER;
  if (kind === "boolean") return BOOLEAN;
  if (kind === "array") return list({});
  return STRING;
}

function option({ options }: ApiField): JsonSchema {
  return { type: "string", ...(options ? { enum: options } : {}) };
}

const asText: ApiValue["example"] = (_field, text) => text;

function constant(value: unknown): ApiValue["example"] {
  return () => value;
}

function list(items: JsonSchema): JsonSchema {
  return { type: "array", items };
}

const LINKS: ApiValue = {
  reads: ({ external }) =>
    list({ $ref: `#/components/schemas/${external ? "ClientLink" : "Link"}` }),
  writes: ({ external }) =>
    list(external ? STRING : { type: "string", format: "uuid" }),
  note: "The ids of the records it links, in place of those it linked",
  example: constant(["<record id>"]),
};

const API_VALUES = {
  text: { reads: byKind, example: asText },
  long_text: { reads: byKind, example: asText },
  number: {
    reads: () => EXACT_NUMBER,
    note: "Send an exact number as a string: a JSON integer past 2^53 is refused",
    example: constant("42.5"),
  },
  boolean: { reads: () => BOOLEAN, example: constant(true) },
  date: {
    reads: () => ({ type: "string", format: "date" }),
    example: constant("2026-11-07"),
  },
  datetime: {
    reads: () => INSTANT,
    writes: () => ZONED_INSTANT,
    note: "Write its zone: Z, or an offset of at most 15:59 either way",
    example: constant("2026-11-07T09:30:00Z"),
  },
  single_select: {
    reads: () => STRING,
    writes: option,
    example: ({ options }) => options?.[0] ?? "Option",
  },
  multi_select: {
    reads: () => list(STRING),
    writes: (field) => list(option(field)),
    example: ({ options }) => (options ?? []).slice(0, 2),
  },
  email: {
    reads: () => STRING,
    writes: () => ({ type: "string", format: "email" }),
    example: constant("ada@example.org"),
  },
  url: {
    reads: () => STRING,
    writes: () => ({ type: "string", format: "uri" }),
    example: constant("https://example.org"),
  },
  phone: { reads: byKind, example: constant("+33 1 23 45 67 89") },
  color: { reads: byKind, example: constant("#1f3fae") },
  place: { reads: byKind, example: constant("48.8566,2.3522") },
  json: { reads: byKind, example: constant('{"key": "value"}') },
  rating: { reads: () => NUMBER, example: constant(4) },
  duration: { reads: () => NUMBER, example: constant(5400) },
  user: {
    reads: () => list(ACCOUNT),
    example: constant(["<user id>"]),
  },
  attachment: {
    reads: () => list({ $ref: "#/components/schemas/Attachment" }),
    writes: () => list(STRING),
    note: "The keys of its files, in place of those it held",
    example: constant(["<attachment key>"]),
  },
  relation_one_to_many: LINKS,
  relation_many_to_many: LINKS,
  formula: { reads: byKind },
  lookup: { reads: byKind },
  rollup: { reads: byKind },
  created_time: { reads: () => INSTANT },
  last_modified_time: { reads: () => INSTANT },
  created_by: { reads: () => ACCOUNT },
  last_modified_by: { reads: () => ACCOUNT },
  autonumber: { reads: () => NUMBER },
  // TableurDB's uuid, or a client table's key as text.
  row_id: { reads: () => STRING },
  // The key of the row's state in its table's circuit, read only.
  row_state: { reads: () => STRING },
  button: { reads: byKind },
} satisfies Record<FieldType, ApiValue>;

/**
 * Whether a program writes the field: a value of its own, or links. In a
 * client's table a link is the key of the row that holds it: the rows on its
 * other side only list it, and it is written where it is held.
 */
export function takesApiWrites(field: {
  fieldType: FieldType;
  external?: boolean;
  relation?: { kind: string; direction: string } | null;
}): boolean {
  if (!isRelationType(field.fieldType)) return isWritableType(field.fieldType);
  return (
    field.external !== true ||
    (field.relation?.kind === "one_to_many" &&
      field.relation.direction === "forward")
  );
}

/** A type no definition names is described by what it reads as. */
function valueOf(fieldType: FieldType): ApiValue {
  return Object.hasOwn(API_VALUES, fieldType)
    ? API_VALUES[fieldType]
    : { reads: byKind };
}

/** What a read gives of the field, in OpenAPI terms. */
export function apiReadSchema(field: ApiField): JsonSchema {
  return valueOf(field.fieldType).reads(field);
}

/** What a write takes for the field, in OpenAPI terms. */
export function apiWriteSchema(field: ApiField): JsonSchema {
  const value = valueOf(field.fieldType);
  return (value.writes ?? value.reads)(field);
}

/** What a client must know to write the field, beyond its schema. */
export function apiValueNote(fieldType: FieldType): string | undefined {
  return valueOf(fieldType).note;
}

/** A value a client writes in the field; none for a field nobody writes. */
export function apiValueExample(field: ApiField, text: string): unknown {
  return valueOf(field.fieldType).example?.(field, text);
}
