/** What the two bases of the demo's laboratory show. */
import {
  CORRECTED,
  DEMO_BASE,
  type SampleStep,
  sampleStep,
} from "./content.js";
import {
  CORRECTED_FINDING,
  OBSERVATION_BASE,
  SEEN_AGAIN,
  conditionStep,
} from "./observations.js";
import {
  type BaseUses,
  type CircuitStep,
  chart,
  either,
  figure,
  pivot,
  rowsOfView,
  tell,
  when,
} from "./uses.js";

/** What a row of each step took to be there. */
function stepsTo(step: SampleStep, meaning: string): readonly CircuitStep[] {
  const whole: CircuitStep[] = [
    { key: "submit", by: "editor" },
    { key: "lock", by: "validator" },
    { key: "sign", meaning },
  ];
  return whole.slice(
    0,
    ["draft", "submitted", "locked", "signed"].indexOf(step),
  );
}

const refused = when("verdict", "is", "Not accepted");
const above = when("above", "is", true);

const WATER: BaseUses = {
  template: DEMO_BASE,
  folder: { name: "Laboratory", tables: ["Samples", "Sites"] },
  settings: [
    {
      table: "Samples",
      name: "code",
      required: true,
      unique: true,
      config: { appearance: "qr" },
    },
  ],
  fields: [
    {
      table: "Sites",
      field: { name: "where", label: "Where", fieldType: "place" },
    },
  ],
  cells: [
    {
      table: "Sites",
      rows: () => ({
        "Alder Bridge": { where: "47.21,-1.55" },
        "Birch Weir": { where: "47.24,-1.52" },
        "Cedar Lock": { where: "47.18,-1.58" },
        "Dune Outfall": { where: "47.22,-1.49" },
        "Elm Ford": { where: "47.2,-1.61" },
        "Fern Spring": { where: "47.26,-1.47" },
      }),
    },
  ],
  computed: [
    {
      table: "Samples",
      label: "Catchment",
      relation: "site",
      target: "catchment",
    },
  ],
  correction: {
    table: "Samples",
    row: "W-0027",
    values: { nitrates: CORRECTED.read },
    reason: "Typed without its decimal point",
    comment: "Read again on the sheet: 8.4, not 84.",
  },
  circuits: [
    {
      table: "Samples",
      shipped: "compliance",
      validates: ["lock"],
      steps: (_, index) => stepsTo(sampleStep(index), "Results approved"),
    },
  ],
  trashed: {
    table: "Samples",
    values: { code: "W-0048 bis", taken_by: "Edsger" },
    reason: "The same bottle, recorded twice",
  },

  views: [
    {
      table: "Samples",
      name: "High nitrates",
      type: "grid",
      config: {
        description: "More than 20 mg/L, over the past month.",
        filter: {
          conjunction: "and",
          conditions: [
            { column: "nitrates", op: "gt", value: 20 },
            {
              column: "taken_on",
              op: "is_within",
              value: { mode: "past_month" },
            },
          ],
        },
        sort: [{ column: "nitrates", direction: "desc" }],
        hiddenFields: ["ph", "turbidity"],
      },
    },
    {
      table: "Samples",
      name: "Taken by Ada",
      type: "grid",
      config: {
        description: "A personal view: nobody else sees it.",
        filter: when("taken_by", "is", "Ada"),
      },
      of: "editor",
    },
    {
      table: "Sites",
      name: "Map",
      type: "map",
      config: { placeColumn: "where" },
    },
    {
      table: "Sites",
      name: "Cards",
      type: "gallery",
      config: {
        titleColumn: "name",
        colorColumn: "catchment",
        cardFields: ["catchment", "contact"],
      },
    },
    {
      table: "Sites",
      name: "By catchment",
      type: "kanban",
      config: { stackColumn: "catchment" },
    },
  ],
  viewSettings: [
    {
      table: "Samples",
      view: "Grid",
      patch: {
        description: "Every sample by verdict, the newest first.",
        sort: [{ column: "taken_on", direction: "desc" }],
        groupBy: [{ column: "verdict", direction: "asc" }],
        frozenColumns: 1,
        aggregations: { nitrates: "avg", ph: "avg" },
        color: { mode: "select", column: "verdict" },
        format: [
          {
            filter: above,
            fields: ["nitrates"],
            style: { fill: "red", bold: true },
          },
        ],
      },
    },
    {
      table: "Samples",
      view: "Not accepted",
      patch: {
        description: "Samples the laboratory did not accept.",
        format: [
          {
            filter: refused,
            fields: "row",
            style: { fill: "red", italic: true },
          },
        ],
      },
      locked: true,
    },
  ],

  readerRules: [
    { table: "Samples", hidden: "taken_by" },
    { table: "Sites", rows: when("catchment", "is", "North") },
  ],
  comments: [
    {
      table: "Samples",
      row: "W-0001",
      thread: [
        {
          by: "commenter",
          to: "editor",
          says: "does this agree with the sheet?",
        },
        { by: "editor", says: "It does, to the decimal." },
      ],
      resolved: true,
    },
  ],

  dashboards: [
    {
      name: "Laboratory",
      description: "Samples by verdict, and their nitrates.",
      widgets: [
        figure(3, "Samples", "Samples", { column: "code", fn: "count_all" }),
        figure(3, "Latest nitrates", "Samples", {
          column: "nitrates",
          fn: "last",
          orderBy: "taken_on",
        }),
        figure(3, "Highest nitrates", "Samples", {
          column: "nitrates",
          fn: "max",
        }),
        figure(3, "Mean pH", "Samples", { column: "ph", fn: "avg" }),
        chart("Samples by verdict", "Samples", "bar", { groupBy: "verdict" }),
        chart("Mean nitrates by week", "Samples", "area", {
          groupBy: "taken_on",
          period: "week",
          column: "nitrates",
          fn: "avg",
        }),
        chart("Spread of nitrates", "Samples", "histogram", {
          column: "nitrates",
          bins: 8,
        }),
        pivot("Mean nitrates by verdict", "Samples", {
          rowsBy: "verdict",
          column: "nitrates",
          fn: "avg",
        }),
        rowsOfView("Not accepted", "Samples", "Not accepted"),
      ],
    },
  ],
  automations: (ids) => [
    {
      table: "Samples",
      name: "A verdict changes",
      trigger: { type: "row_updated", columns: ["verdict"] },
      actions: [
        tell(ids, ["owner", "validator"], "{{code}} is now {{verdict}}."),
      ],
    },
    {
      table: "Samples",
      name: "A sample is not accepted",
      trigger: { type: "enters_filter", filter: refused },
      actions: [
        either(
          above,
          [
            tell(
              ids,
              ["owner", "editor"],
              "{{code}} holds {{nitrates}} mg/L of nitrates.",
            ),
          ],
          [
            tell(
              ids,
              ["owner"],
              "{{code}} is not accepted, its nitrates in order.",
            ),
          ],
        ),
      ],
    },
    {
      table: "Samples",
      name: "The form is sent",
      trigger: {
        type: "form_submitted",
        viewId: ids.view("Samples", "Record a sample"),
      },
      actions: [tell(ids, ["editor"], "{{code}} was recorded from the form.")],
    },
    {
      table: "Samples",
      name: "A sample is taken out",
      trigger: { type: "row_deleted" },
      actions: [tell(ids, ["owner"], "{{code}} was taken out.")],
    },
  ],
  links: [
    { view: ["Samples", "Not accepted"], copy: true },
    { view: ["Samples", "By verdict"], password: true, days: 14, copy: true },
    { view: ["Samples", "Record a sample"] },
    { days: 30 },
  ],
  feeds: [["Samples", "Calendar"]],
};

const CLINIC: BaseUses = {
  template: OBSERVATION_BASE,
  folder: { name: "Ward", tables: ["People", "Visits", "Conditions"] },
  settings: [{ table: "People", name: "code", config: { appearance: "qr" } }],
  fields: [
    {
      table: "Visits",
      field: {
        name: "urgent",
        label: "Urgent",
        fieldType: "formula",
        formulaSource: '{Kind} = "Emergency"',
      },
    },
  ],
  relations: [
    {
      table: "Conditions",
      to: "Conditions",
      name: "first_seen_as",
      label: "First seen as",
      inverseName: "seen_again_as",
      inverseLabel: "Seen again as",
      kind: "one_to_many",
      links: SEEN_AGAIN,
    },
  ],
  computed: [
    {
      table: "Visits",
      label: "Person code",
      relation: "person",
      target: "code",
    },
  ],
  correction: {
    table: "Conditions",
    row: "C-0009",
    values: { finding: CORRECTED_FINDING.read },
    reason: "Typed as another finding",
    comment: "Read again on the sheet: heartburn, not gastritis.",
  },
  circuits: [
    {
      table: "Conditions",
      shipped: "compliance",
      validates: ["lock"],
      steps: (_, index) => stepsTo(conditionStep(index), "Finding confirmed"),
    },
  ],

  views: [
    {
      table: "Visits",
      name: "This month",
      type: "grid",
      config: {
        filter: when("visited_on", "is_within", { mode: "this_month" }),
      },
    },
    {
      table: "People",
      name: "By sex",
      type: "kanban",
      config: { stackColumn: "sex" },
    },
    {
      table: "Conditions",
      name: "Seen again",
      type: "list",
      config: {
        description: "Each finding, and under it the same one seen again.",
        parentColumn: "first_seen_as",
      },
    },
    {
      table: "Conditions",
      name: "Calendar",
      type: "calendar",
      config: { startColumn: "started_on" },
    },
    {
      table: "Conditions",
      name: "Timeline",
      type: "timeline",
      config: { startColumn: "started_on" },
    },
  ],
  viewSettings: [
    {
      table: "Visits",
      view: "Grid",
      patch: {
        description: "Every visit, the newest first.",
        sort: [{ column: "visited_on", direction: "desc" }],
        color: { mode: "select", column: "kind" },
        format: [
          {
            filter: when("kind", "is", "Emergency"),
            fields: ["kind"],
            style: { fill: "red", bold: true },
          },
        ],
        rowHeight: "medium",
      },
    },
  ],

  readerRules: [
    { table: "People", hidden: "born" },
    { table: "Visits", rows: when("kind", "is", "Consultation") },
  ],
  comments: [
    {
      table: "Conditions",
      row: "C-0001",
      thread: [{ by: "commenter", says: "Seen on the ward sheet." }],
    },
  ],

  dashboards: [
    {
      name: "Ward",
      description: "Visits by kind, and what was found.",
      widgets: [
        figure(4, "People", "People", { column: "code", fn: "count_all" }),
        figure(4, "Visits", "Visits", { column: "code", fn: "count_all" }),
        figure(4, "Findings", "Conditions", {
          column: "code",
          fn: "count_all",
        }),
        chart("Visits by kind", "Visits", "pie", { groupBy: "kind" }),
        chart("Findings by day", "Conditions", "line", {
          groupBy: "started_on",
          period: "day",
        }),
        pivot(
          "Findings by name and week",
          "Conditions",
          { rowsBy: "finding", columnsBy: "started_on", columnsPeriod: "week" },
          [12, 5],
        ),
        rowsOfView("Visits of the month", "Visits", "This month"),
      ],
    },
  ],
  automations: (ids) => [
    {
      table: "Conditions",
      name: "The form is sent",
      trigger: {
        type: "form_submitted",
        viewId: ids.view("Conditions", "Record a finding"),
      },
      actions: [
        tell(ids, ["owner", "editor"], "{{finding}} was recorded as {{code}}."),
      ],
    },
    {
      table: "Conditions",
      name: "A finding is signed",
      trigger: { type: "step_taken", transition: "sign" },
      actions: [tell(ids, ["validator"], "{{code}} is signed.")],
    },
  ],
  links: [
    { view: ["Conditions", "Record a finding"] },
    {
      view: ["Visits", "Calendar"],
      password: true,
      days: 7,
      embed: ["https://embed.example"],
    },
    { password: true, days: 14 },
  ],
  feeds: [["Visits", "Calendar"]],
};

export const LABORATORY: readonly BaseUses[] = [WATER, CLINIC];
