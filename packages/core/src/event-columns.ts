import type { MadeNames } from "./made-names";

/**
 * The columns a calendar file is read as, in order, whatever its events
 * say: an import names them in its reader's language, so what a column
 * holds is known by its place.
 */
export const EVENT_COLUMNS = [
  "title",
  "start",
  "end",
  "allDay",
  "location",
  "description",
  "status",
  "organizer",
  "attendees",
  "categories",
  "link",
  "identifier",
] as const satisfies ReadonlyArray<keyof MadeNames["event"]>;

export type EventColumn = (typeof EVENT_COLUMNS)[number];
