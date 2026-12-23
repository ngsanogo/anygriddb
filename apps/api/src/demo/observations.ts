/**
 * A second base of the demo: the people, visits, and findings of a clinic
 * that does not exist. Every code, year, and word is made up, and the same
 * at each start; only the days are counted from the one the demo is made.
 */
import type { BaseTemplate } from "@tableurdb/core";
import type { SampleStep } from "./content.js";

export const PERSON_COUNT = 16;
export const VISIT_COUNT = 32;
export const CONDITION_COUNT = 36;

const SEXES = ["Female", "Male"] as const;
const KINDS = ["Consultation", "Follow-up", "Emergency"] as const;
const FINDINGS = [
  "Heartburn",
  "Chest pain",
  "Back pain",
  "Headache",
  "Cough",
  "Joint pain",
] as const;

/** How far along its circuit a finding is: the oldest went the whole way. */
export function conditionStep(index: number): SampleStep {
  if (index < 10) return "signed";
  if (index < 18) return "locked";
  if (index < 26) return "submitted";
  return "draft";
}

/** The finding whose name was typed as another one. */
export const CORRECTED_FINDING = {
  condition: 8,
  typed: "Gastritis",
  read: "Heartburn",
} as const;

/** The visit a finding was made at: the oldest at the oldest. */
const visitOf = (index: number) =>
  Math.floor((index * VISIT_COUNT) / CONDITION_COUNT);

/**
 * The findings a person came back with: half a round of the visits later,
 * the same person is seen for the same thing, but for the one corrected.
 */
const CAME_BACK_AFTER = 18;
const codeOf = (index: number) => `C-${String(index + 1).padStart(4, "0")}`;
export const SEEN_AGAIN: Readonly<Record<string, readonly string[]>> =
  Object.fromEntries(
    Array.from(
      { length: CONDITION_COUNT - CAME_BACK_AFTER },
      (_, index) => index,
    )
      .filter((index) => index !== CORRECTED_FINDING.condition)
      .map((index) => [codeOf(index + CAME_BACK_AFTER), [codeOf(index)]]),
  );

const dayOf = (visit: number) => ({ day: visit - VISIT_COUNT + 1 });

const people = Array.from({ length: PERSON_COUNT }, (_, index) => ({
  code: `P-${String(index + 1).padStart(4, "0")}`,
  born: 1948 + ((index * 7) % 52),
  sex: SEXES[index % SEXES.length] ?? "Female",
}));

const visits = Array.from({ length: VISIT_COUNT }, (_, index) => ({
  code: `V-${String(index + 1).padStart(4, "0")}`,
  visited_on: dayOf(index),
  kind: KINDS[index % KINDS.length] ?? "Consultation",
}));

const conditions = Array.from({ length: CONDITION_COUNT }, (_, index) => ({
  code: codeOf(index),
  finding:
    index === CORRECTED_FINDING.condition
      ? CORRECTED_FINDING.typed
      : (FINDINGS[index % FINDINGS.length] ?? "Heartburn"),
  started_on: dayOf(visitOf(index)),
}));

export const OBSERVATION_BASE: BaseTemplate = {
  id: "observations",
  name: "Clinic observations",
  description:
    "Made-up people, visits, and findings, of a clinic that does not exist.",
  tables: [
    {
      key: "people",
      name: "People",
      columns: [
        { name: "code", label: "Person", fieldType: "text" },
        {
          name: "born",
          label: "Born",
          fieldType: "number",
          config: { number: { precision: 0 } },
        },
        {
          name: "sex",
          label: "Sex",
          fieldType: "single_select",
          config: {
            options: [
              { name: "Female", color: "purple" },
              { name: "Male", color: "blue" },
            ],
          },
        },
      ],
      rows: people,
    },
    {
      key: "visits",
      name: "Visits",
      columns: [
        { name: "code", label: "Visit", fieldType: "text" },
        { name: "visited_on", label: "Visited on", fieldType: "date" },
        {
          name: "kind",
          label: "Kind",
          fieldType: "single_select",
          config: {
            options: [
              { name: "Consultation", color: "blue" },
              { name: "Follow-up", color: "yellow" },
              { name: "Emergency", color: "red" },
            ],
          },
        },
      ],
      rows: visits,
      views: [
        {
          name: "Calendar",
          viewType: "calendar",
          config: { startColumn: "visited_on" },
        },
        {
          name: "By kind",
          viewType: "kanban",
          config: { stackColumn: "kind" },
        },
      ],
    },
    {
      key: "conditions",
      name: "Conditions",
      columns: [
        { name: "code", label: "Condition", fieldType: "text" },
        { name: "finding", label: "Finding", fieldType: "text" },
        { name: "started_on", label: "Started on", fieldType: "date" },
      ],
      rows: conditions,
      views: [
        {
          name: "Record a finding",
          viewType: "form",
          config: {
            form: {
              title: "Record a finding",
              fields: [
                { column: "code", required: true },
                { column: "finding", required: true },
                { column: "started_on" },
              ],
            },
          },
        },
      ],
    },
  ],
  links: [
    {
      from: "visits",
      to: "people",
      label: "Person",
      inverseLabel: "Visits",
      name: "person",
      inverseName: "visits",
      multiple: false,
      rows: visits.map((_, index) => [index, index % PERSON_COUNT]),
    },
    {
      from: "conditions",
      to: "visits",
      label: "Visit",
      inverseLabel: "Conditions",
      name: "visit",
      inverseName: "conditions",
      multiple: false,
      rows: conditions.map((_, index) => [index, visitOf(index)]),
    },
  ],
  computed: [
    {
      table: "people",
      label: "Visits made",
      relation: "visits",
      target: "code",
      fn: "count",
    },
    {
      table: "visits",
      label: "Findings recorded",
      relation: "conditions",
      target: "code",
      fn: "count",
    },
  ],
};
