/**
 * What a demo holds: the water samples of a laboratory that does not
 * exist. Every name, site, and figure is made up, and the same at each
 * start; only the days are counted from the one the demo is made.
 */
import type { BaseTemplate } from "@anygriddb/core";

type Site = { name: string; catchment: string; contact: string };

const SITES: readonly Site[] = [
  { name: "Alder Bridge", catchment: "North", contact: "alder@example.org" },
  { name: "Birch Weir", catchment: "North", contact: "birch@example.org" },
  { name: "Cedar Lock", catchment: "East", contact: "cedar@example.org" },
  { name: "Dune Outfall", catchment: "Coast", contact: "dune@example.org" },
  { name: "Elm Ford", catchment: "East", contact: "elm@example.org" },
  { name: "Fern Spring", catchment: "North", contact: "fern@example.org" },
];

const TAKEN_BY = ["Ada", "Grace", "Alan", "Edsger"];

export const SAMPLE_COUNT = 48;

/** Nitrates above it, in mg/L, refuse a sample. */
const REFUSED_ABOVE = 50;

/** How far along its circuit a sample is: the oldest went the whole way. */
export type SampleStep = "draft" | "submitted" | "locked" | "signed";

export function sampleStep(index: number): SampleStep {
  if (index < 14) return "signed";
  if (index < 24) return "locked";
  if (index < 34) return "submitted";
  return "draft";
}

/** The sample whose nitrates were typed without their decimal point. */
export const CORRECTED = { sample: 26, typed: 84, read: 8.4 } as const;

function sample(index: number) {
  // Spread by steps that share no divisor: no two sites read alike.
  const nitrates = 6 + ((index * 17) % 41) + ((index * 7) % 10) / 10;
  const high = index % 11 === 5;
  const measured =
    index === CORRECTED.sample
      ? CORRECTED.typed
      : high
        ? nitrates + REFUSED_ABOVE
        : nitrates;
  const draft = sampleStep(index) === "draft";
  return {
    code: `W-${String(index + 1).padStart(4, "0")}`,
    taken_on: { day: index - SAMPLE_COUNT + 1 },
    ph: 6.8 + ((index * 13) % 15) / 10,
    nitrates: Math.round(measured * 10) / 10,
    turbidity: Math.round((0.4 + ((index * 23) % 47) / 10) * 10) / 10,
    verdict: draft ? "Pending" : high ? "Not accepted" : "Accepted",
    taken_by: TAKEN_BY[index % TAKEN_BY.length] ?? null,
  };
}

const samples = Array.from({ length: SAMPLE_COUNT }, (_, index) =>
  sample(index),
);

export const DEMO_BASE: BaseTemplate = {
  id: "demo",
  name: "Water quality",
  description: "Made-up samples, from the river to the signature.",
  tables: [
    {
      key: "samples",
      name: "Samples",
      columns: [
        { name: "code", label: "Sample", fieldType: "text" },
        { name: "taken_on", label: "Taken on", fieldType: "date" },
        {
          name: "verdict",
          label: "Verdict",
          fieldType: "single_select",
          config: {
            options: [
              { name: "Pending", color: "gray" },
              { name: "Accepted", color: "green" },
              { name: "Not accepted", color: "red" },
            ],
          },
        },
        {
          name: "nitrates",
          label: "Nitrates (mg/L)",
          fieldType: "number",
          config: { number: { precision: 1 } },
        },
        {
          name: "above",
          label: `Above ${REFUSED_ABOVE} mg/L`,
          fieldType: "formula",
          formulaSource: `{Nitrates (mg/L)} > ${REFUSED_ABOVE}`,
        },
        {
          name: "ph",
          label: "pH",
          fieldType: "number",
          config: { number: { precision: 1 } },
        },
        {
          name: "turbidity",
          label: "Turbidity (NTU)",
          fieldType: "number",
          config: { number: { precision: 1 } },
        },
        { name: "taken_by", label: "Taken by", fieldType: "text" },
        { name: "remarks", label: "Remarks", fieldType: "long_text" },
      ],
      rows: samples,
      views: [
        {
          name: "By verdict",
          viewType: "kanban",
          config: { stackColumn: "verdict" },
        },
        {
          name: "Calendar",
          viewType: "calendar",
          config: { startColumn: "taken_on" },
        },
        {
          name: "Not accepted",
          viewType: "grid",
          config: {
            filter: {
              conjunction: "and",
              conditions: [
                { column: "verdict", op: "is", value: "Not accepted" },
              ],
            },
          },
        },
        {
          name: "Record a sample",
          viewType: "form",
          config: {
            form: {
              title: "Record a sample",
              fields: [
                { column: "code", required: true },
                { column: "taken_on", required: true },
                { column: "ph" },
                { column: "nitrates" },
                { column: "turbidity" },
                { column: "remarks" },
              ],
            },
          },
        },
      ],
    },
    {
      key: "sites",
      name: "Sites",
      columns: [
        { name: "name", label: "Site", fieldType: "text" },
        {
          name: "catchment",
          label: "Catchment",
          fieldType: "single_select",
          config: {
            options: [
              { name: "North", color: "blue" },
              { name: "East", color: "yellow" },
              { name: "Coast", color: "purple" },
            ],
          },
        },
        { name: "contact", label: "Contact", fieldType: "email" },
      ],
      rows: SITES.map((site) => ({ ...site })),
    },
  ],
  links: [
    {
      from: "samples",
      to: "sites",
      label: "Site",
      inverseLabel: "Samples",
      name: "site",
      inverseName: "samples",
      multiple: false,
      rows: samples.map((_, index) => [index, (index * 5) % SITES.length]),
    },
  ],
  computed: [
    {
      table: "sites",
      label: "Samples taken",
      relation: "samples",
      target: "code",
      fn: "count",
    },
    {
      table: "sites",
      label: "Highest nitrates",
      relation: "samples",
      target: "nitrates",
      fn: "max",
    },
  ],
};
