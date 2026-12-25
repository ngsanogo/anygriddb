/**
 * What the page of a dashboard says to the frame of an extension (ADR
 * 0240), and what it takes from it: plain functions, so that the frame's
 * component only wires them to the window.
 */
import {
  EXTENSION_PROTOCOL,
  extensionRequestSchema,
  ownValue,
  type ExtensionField,
  type ExtensionMessage,
  type ExtensionRequest,
  type ExtensionRow,
  type InstalledExtension,
} from "@tableurdb/core";

/** The frame's own window, as the browser names the sender of a message. */
type Sender = MessageEventSource | null;

/**
 * A message the frame of this widget sent, when it is one this exchange
 * knows. A page without an origin says so (`"null"`): anything else did
 * not come from an extension's page, whatever window carried it.
 */
export function requestFrom(
  event: { source: Sender; origin: string; data: unknown },
  frame: Sender,
): ExtensionRequest | null {
  if (frame === null || event.source !== frame || event.origin !== "null") {
    return null;
  }
  const request = extensionRequestSchema.safeParse(event.data);
  return request.success ? request.data : null;
}

/** What a frame is told of where it is drawn. */
export function contextMessage(input: {
  extension: InstalledExtension;
  title: string;
  locale: string;
  theme: "light" | "dark";
  /** The options the widget keeps: those the extension asks for are told. */
  options: Readonly<Record<string, string>>;
}): ExtensionMessage {
  const { extension } = input;
  return {
    tableurdb: EXTENSION_PROTOCOL,
    type: "context",
    extension: { id: extension.id, version: extension.version },
    title: input.title,
    locale: input.locale,
    theme: input.theme,
    reads: extension.reads,
    options: Object.fromEntries(
      extension.options.flatMap(({ key }) => {
        const typed = ownValue(input.options, key);
        return typed === undefined ? [] : [[key, typed]];
      }),
    ),
  };
}

/**
 * The rows a frame is given: the fields the view shows, in its order, and
 * for each row those fields alone. A row holds more than its fields (what
 * the instance keeps of it); none of that is told.
 */
export function rowsMessage<
  Column extends { name: string; label: string; fieldType: string },
>(input: {
  columns: readonly Column[];
  rows: ReadonlyArray<Readonly<Record<string, unknown>> & { id: string }>;
  /** A cell's text, as the page writes it for its reader. */
  text: (value: unknown, column: Column) => string;
  /** The rows the view holds; unknown when they were not counted. */
  total: number | null | undefined;
}): ExtensionMessage {
  const fields: ExtensionField[] = input.columns.map((column) => ({
    name: column.name,
    label: column.label,
    type: column.fieldType,
  }));
  const rows: ExtensionRow[] = input.rows.map((row) => ({
    id: row.id,
    cells: Object.fromEntries(
      input.columns.map((column) => {
        const value = ownValue(row, column.name) ?? null;
        return [column.name, { value, text: input.text(value, column) }];
      }),
    ),
  }));
  return {
    tableurdb: EXTENSION_PROTOCOL,
    type: "rows",
    fields,
    rows,
    more:
      input.total !== null &&
      input.total !== undefined &&
      input.total > rows.length,
  };
}

/** The theme the page is drawn in, as its root element says it. */
export function shownTheme(root: {
  dataset: { theme?: string };
}): "light" | "dark" {
  return root.dataset.theme === "dark" ? "dark" : "light";
}
