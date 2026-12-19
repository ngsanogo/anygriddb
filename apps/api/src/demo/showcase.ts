/**
 * A base of the demo that uses every kind of field. Every name and figure
 * is made up; only the days are counted from the one the demo is made.
 */
import type { BaseTemplate } from "@anygriddb/core";

export const KIND_COUNT = 3;
export const PLACE_COUNT = 4;
export const RECORD_COUNT = 6;

const KINDS = [
  { name: "Survey", tone: "#1f3fae" },
  { name: "Repair", tone: "#0f7b4c" },
  { name: "Visit", tone: "#9a3412" },
] as const;

const PLACES = [
  { name: "North quay", where: "47.21,-1.55" },
  { name: "Mill yard", where: "47.24,-1.52" },
  { name: "Hill station", where: "47.18,-1.58" },
  { name: "Canal lock", where: "47.22,-1.49" },
] as const;

const STATES = ["Open", "Held", "Closed"] as const;
const TAGS = [
  ["river", "daily"],
  ["night"],
  ["river", "urgent"],
  ["daily"],
  ["urgent"],
  ["night", "daily"],
] as const;

function record(index: number) {
  return {
    title: `Record ${index + 1}`,
    notes: `Made-up notes for record ${index + 1}.`,
    amount: 8 + index * 3,
    done: STATES[index % STATES.length] === "Closed",
    on_day: { day: index - 3 },
    at: { day: index - 2, at: "09:30" },
    state: STATES[index % STATES.length] ?? "Open",
    tags: [...(TAGS[index] ?? ["daily"])],
    email: `record${index + 1}@example.org`,
    site: "https://records.example",
    phone: `+1202555010${index + 1}`,
    tone: KINDS[index % KINDS.length]?.tone ?? "#1f3fae",
    where: PLACES[index % PLACES.length]?.where ?? "47.21,-1.55",
    meta: `{"lot":"${index + 1}","ok":true}`,
    score: (index % 5) + 1,
    spent: 600 * (index + 1),
  };
}

const records = Array.from({ length: RECORD_COUNT }, (_, index) =>
  record(index),
);

export const FIELD_TYPES_BASE: BaseTemplate = {
  id: "every-field",
  name: "Every field",
  description: "Made-up rows that use each kind of field.",
  tables: [
    {
      key: "kinds",
      name: "Kinds",
      columns: [
        { name: "name", label: "Kind", fieldType: "text" },
        { name: "tone", label: "Tone", fieldType: "color" },
      ],
      rows: KINDS.map((kind) => ({ ...kind })),
    },
    {
      key: "places",
      name: "Places",
      columns: [
        { name: "name", label: "Place", fieldType: "text" },
        { name: "where", label: "Where", fieldType: "place" },
      ],
      rows: PLACES.map((place) => ({ ...place })),
    },
    {
      key: "records",
      name: "Records",
      columns: [
        { name: "title", label: "Title", fieldType: "text" },
        { name: "notes", label: "Notes", fieldType: "long_text" },
        {
          name: "amount",
          label: "Amount",
          fieldType: "number",
          config: { number: { precision: 0 } },
        },
        { name: "done", label: "Done", fieldType: "boolean" },
        { name: "on_day", label: "On", fieldType: "date" },
        { name: "at", label: "At", fieldType: "datetime" },
        {
          name: "state",
          label: "State",
          fieldType: "single_select",
          config: {
            options: [
              { name: "Open", color: "blue" },
              { name: "Held", color: "yellow" },
              { name: "Closed", color: "green" },
            ],
          },
        },
        {
          name: "tags",
          label: "Tags",
          fieldType: "multi_select",
          config: {
            options: [
              { name: "river", color: "blue" },
              { name: "daily", color: "gray" },
              { name: "urgent", color: "red" },
              { name: "night", color: "purple" },
            ],
          },
        },
        { name: "email", label: "Email", fieldType: "email" },
        { name: "site", label: "Website", fieldType: "url" },
        { name: "phone", label: "Phone", fieldType: "phone" },
        { name: "tone", label: "Tone", fieldType: "color" },
        { name: "where", label: "Where", fieldType: "place" },
        { name: "meta", label: "Meta", fieldType: "json" },
        {
          name: "score",
          label: "Score",
          fieldType: "rating",
          config: { ratingMax: 5 },
        },
        { name: "spent", label: "Spent", fieldType: "duration" },
        { name: "assignee", label: "Assignee", fieldType: "user" },
        { name: "files", label: "Files", fieldType: "attachment" },
        {
          name: "high",
          label: "High amount",
          fieldType: "formula",
          formulaSource: "{Amount} > 14",
        },
        { name: "made_at", label: "Made at", fieldType: "created_time" },
        {
          name: "changed_at",
          label: "Changed at",
          fieldType: "last_modified_time",
        },
        { name: "made_by", label: "Made by", fieldType: "created_by" },
        {
          name: "changed_by",
          label: "Changed by",
          fieldType: "last_modified_by",
        },
        { name: "number", label: "No.", fieldType: "autonumber" },
        { name: "ref", label: "Ref", fieldType: "row_id" },
        { name: "circuit", label: "Circuit", fieldType: "row_state" },
        {
          name: "open",
          label: "Open",
          fieldType: "button",
          config: {
            button: {
              label: "Open",
              action: "open_url",
              url: "https://example.org/records",
            },
          },
        },
      ],
      rows: records,
      views: [
        {
          name: "By state",
          viewType: "kanban",
          config: { stackColumn: "state" },
        },
        {
          name: "Calendar",
          viewType: "calendar",
          config: { startColumn: "on_day" },
        },
        {
          name: "Timeline",
          viewType: "timeline",
          config: { startColumn: "on_day" },
        },
        {
          name: "Cards",
          viewType: "gallery",
          config: { titleColumn: "title", colorColumn: "state" },
        },
        {
          name: "Record a row",
          viewType: "form",
          config: {
            form: {
              title: "Record a row",
              fields: [
                { column: "title", required: true },
                { column: "amount" },
                { column: "state" },
                { column: "notes" },
              ],
            },
          },
        },
        {
          name: "Open only",
          viewType: "grid",
          config: {
            filter: {
              conjunction: "and",
              conditions: [{ column: "state", op: "is", value: "Open" }],
            },
          },
        },
      ],
    },
  ],
  links: [
    {
      from: "records",
      to: "kinds",
      label: "Kind",
      inverseLabel: "Records",
      name: "kind",
      inverseName: "records",
      multiple: false,
      rows: records.map((_, index) => [index, index % KIND_COUNT]),
    },
    {
      from: "records",
      to: "places",
      label: "Place",
      inverseLabel: "Records",
      name: "place",
      inverseName: "records",
      multiple: false,
      rows: records.map((_, index) => [index, index % PLACE_COUNT]),
    },
    {
      from: "records",
      to: "records",
      label: "Under",
      inverseLabel: "Holds",
      name: "under",
      inverseName: "holds",
      multiple: false,
      rows: records.flatMap((_, index) =>
        index < 3 ? [] : [[index, index - 3] as [number, number]],
      ),
    },
    {
      from: "records",
      to: "records",
      label: "Related",
      inverseLabel: "Related to",
      name: "related",
      inverseName: "related_to",
      multiple: true,
      rows: records.flatMap((_, index) =>
        index === 0
          ? [
              [0, 1],
              [0, 2],
            ]
          : [],
      ),
    },
  ],
  computed: [
    {
      table: "records",
      label: "Kind name",
      relation: "kind",
      target: "name",
    },
    {
      table: "places",
      label: "Records here",
      relation: "records",
      target: "title",
      fn: "count",
    },
    {
      table: "kinds",
      label: "Amount held",
      relation: "records",
      target: "amount",
      fn: "sum",
    },
  ],
};
