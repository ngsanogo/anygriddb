/**
 * What the demo shows of the product's templates, and of the base that
 * uses every kind of field.
 */
import { AppError, findTemplate, type BaseTemplate } from "@anygriddb/core";
import { FIELD_TYPES_BASE } from "./showcase.js";
import { type BaseUses, type CircuitStep, stepsByRow, when } from "./uses.js";

function shipped(id: string): BaseTemplate {
  const template = findTemplate(id);
  if (!template) throw new AppError("no_row", id);
  return template;
}

const coordinate = (name: string, label: string) =>
  ({
    name,
    label,
    fieldType: "number",
    config: { number: { precision: 2 } },
  }) as const;

const SENT: readonly CircuitStep[] = [{ key: "submit", by: "editor" }];
const REVIEWED: readonly CircuitStep[] = [
  ...SENT,
  { key: "approve", by: "validator" },
];
/** A simple review whose approval a validator may give too. */
const REVIEW = {
  shipped: "simple_review",
  validates: ["approve", "reject"],
} as const;

const ONCE: readonly CircuitStep[] = [...SENT, { key: "approve_first" }];
const TWICE: readonly CircuitStep[] = [
  ...ONCE,
  { key: "approve_second", by: "approver" },
];

const CRM: BaseUses = {
  template: shipped("crm"),
  folder: { name: "Sales", tables: ["Companies", "Deals"] },
  relations: [
    {
      table: "Contacts",
      to: "Deals",
      name: "deals",
      label: "Deals",
      inverseName: "contacts",
      inverseLabel: "Contacts",
      kind: "many_to_many",
      links: {
        "Inès Martin": ["Production line"],
        "Paul Durand": ["Annual audit", "Citizen portal"],
      },
    },
  ],
  computed: [
    { table: "Deals", label: "City", relation: "company", target: "ville" },
    {
      table: "Companies",
      label: "Open deals",
      relation: "deals",
      target: "titre",
      fn: "count",
      filter: when("etape", "is_none_of", ["Won", "Lost"]),
    },
  ],
  circuits: [
    {
      table: "Deals",
      ...REVIEW,
      steps: stepsByRow({
        "Citizen portal": REVIEWED,
        "Production line": SENT,
      }),
    },
  ],
  views: [
    {
      table: "Companies",
      name: "By industry",
      type: "kanban",
      config: { stackColumn: "secteur" },
    },
    {
      table: "Companies",
      name: "Cards",
      type: "gallery",
      config: {
        titleColumn: "nom",
        colorColumn: "secteur",
        cardFields: ["ville", "site"],
      },
    },
    {
      table: "Contacts",
      name: "Add a contact",
      type: "form",
      config: {
        form: {
          title: "Add a contact",
          fields: [
            { column: "nom", required: true },
            { column: "email", required: true },
            { column: "telephone" },
            { column: "role" },
          ],
        },
      },
    },
  ],
  viewSettings: [
    {
      table: "Deals",
      view: "Grid",
      patch: {
        description: "The pipeline as a grid, the largest deal first.",
        sort: [{ column: "montant", direction: "desc" }],
        aggregations: { montant: "sum" },
        frozenColumns: 1,
        color: {
          mode: "rules",
          rules: [
            { filter: when("etape", "is", "Won"), color: "green" },
            { filter: when("montant", "gt", 20_000), color: "blue" },
          ],
        },
        format: [
          {
            filter: when("etape", "is", "Won"),
            fields: ["etape", "montant"],
            style: { fill: "green", bold: true },
          },
        ],
      },
    },
  ],
  readerRules: [{ table: "Contacts", hidden: "email" }],
  comments: [
    {
      table: "Deals",
      row: "Annual audit",
      thread: [{ by: "commenter", says: "Amount checked against the quote." }],
    },
  ],
  dashboards: [
    {
      name: "Pipeline",
      description: "Amounts by stage, and the deals themselves.",
      widgets: [
        {
          title: "Deals",
          kind: "metric",
          table: "Deals",
          size: [4, 2],
          config: { column: "titre", fn: "count_all" },
        },
        {
          title: "Total amount",
          kind: "metric",
          table: "Deals",
          size: [4, 2],
          config: { column: "montant", fn: "sum" },
        },
        {
          title: "Amount of the last deal to close",
          kind: "metric",
          table: "Deals",
          size: [4, 2],
          config: { column: "montant", fn: "last", orderBy: "cloture" },
        },
        {
          title: "Weighted amount by stage",
          kind: "chart",
          table: "Deals",
          config: {
            groupBy: "etape",
            chartType: "bar_horizontal",
            column: "pondere",
            fn: "sum",
          },
        },
        {
          title: "Amount by stage",
          kind: "pivot",
          table: "Deals",
          size: [6, 4],
          config: { rowsBy: "etape", column: "montant", fn: "sum" },
        },
        {
          title: "The pipeline",
          kind: "view_embed",
          table: "Deals",
          view: "Pipeline",
          size: [12, 4],
        },
      ],
    },
  ],
  automations: (ids) => [
    {
      table: "Deals",
      name: "A deal is recorded",
      trigger: { type: "row_created" },
      actions: [
        {
          type: "notify",
          users: [ids.person("editor")],
          message: "{{titre}} joined the pipeline.",
        },
      ],
    },
    {
      table: "Deals",
      name: "A deal is won",
      trigger: { type: "enters_filter", filter: when("etape", "is", "Won") },
      actions: [{ type: "update_record", values: { probabilite: "100" } }],
    },
    {
      table: "Deals",
      name: "A deal is approved",
      trigger: { type: "step_taken", transition: "approve" },
      actions: [
        {
          type: "notify",
          users: [ids.person("editor")],
          message: "{{titre}} is approved.",
        },
      ],
    },
  ],
  links: [{ view: ["Deals", "Pipeline"], copy: true }],
};

const PROJECTS: BaseUses = {
  template: shipped("projects"),
  folder: { name: "Delivery", tables: ["Projects", "Tasks"] },
  relations: [
    {
      table: "Tasks",
      to: "Tasks",
      name: "follows",
      label: "Follows",
      inverseName: "leads_to",
      inverseLabel: "Leads to",
      kind: "one_to_many",
      links: {
        Integration: ["Mockups"],
        "Acceptance testing": ["Integration"],
      },
    },
  ],
  computed: [
    {
      table: "Tasks",
      label: "Project status",
      relation: "project",
      target: "statut",
    },
    {
      table: "Projects",
      label: "Tasks still open",
      relation: "tasks",
      target: "tache",
      fn: "count",
      filter: when("statut", "is_not", "Done"),
    },
  ],
  circuits: [
    {
      table: "Tasks",
      ...REVIEW,
      steps: stepsByRow({ Mockups: REVIEWED, Integration: SENT }),
    },
  ],
  views: [
    {
      table: "Tasks",
      name: "In order",
      type: "list",
      config: {
        description: "Each task under the one it follows.",
        parentColumn: "follows",
      },
    },
    {
      table: "Tasks",
      name: "Timeline",
      type: "timeline",
      config: { startColumn: "echeance", dependencyColumn: "follows" },
    },
    {
      table: "Tasks",
      name: "Calendar",
      type: "calendar",
      config: { startColumn: "echeance" },
    },
  ],
  comments: [
    {
      table: "Tasks",
      row: "Acceptance testing",
      thread: [
        { by: "commenter", says: "The test plan waits for the integration." },
      ],
    },
  ],
  dashboards: [
    {
      name: "Delivery",
      description: "Hours by week and by status, and the projects.",
      widgets: [
        {
          title: "Tasks",
          kind: "metric",
          table: "Tasks",
          size: [6, 2],
          config: { column: "tache", fn: "count_all" },
        },
        {
          title: "Hours estimated",
          kind: "metric",
          table: "Tasks",
          size: [6, 2],
          config: { column: "estimation", fn: "sum" },
        },
        {
          title: "Hours due by week",
          kind: "chart",
          table: "Tasks",
          config: {
            groupBy: "echeance",
            chartType: "area",
            period: "week",
            column: "estimation",
            fn: "sum",
          },
        },
        {
          title: "Hours by status",
          kind: "pivot",
          table: "Tasks",
          size: [6, 4],
          config: { rowsBy: "statut", column: "estimation", fn: "sum" },
        },
        {
          title: "Projects",
          kind: "view_embed",
          table: "Projects",
          view: "Timeline",
          size: [12, 4],
        },
      ],
    },
  ],
  automations: (ids) => [
    {
      table: "Projects",
      name: "A project starts with its plan",
      trigger: { type: "row_created" },
      actions: [
        {
          type: "create_record",
          tableId: ids.table("Tasks"),
          values: { tache: "Plan {{nom}}", statut: "To do" },
        },
      ],
    },
  ],
};

const INVENTORY: BaseUses = {
  template: shipped("inventory"),
  folder: { name: "Stock", tables: ["Suppliers", "Products"] },
  settings: [
    { table: "Products", name: "reference", config: { appearance: "barcode" } },
  ],
  computed: [
    {
      table: "Products",
      label: "Order from",
      relation: "supplier",
      target: "email",
    },
    {
      table: "Suppliers",
      label: "Mean stock",
      relation: "products",
      target: "stock",
      fn: "avg",
    },
  ],
  views: [
    {
      table: "Products",
      name: "To reorder",
      type: "grid",
      config: {
        description: "Products under their reorder point.",
        filter: when("a_commander", "is", true),
        hiddenFields: ["valeur"],
      },
    },
    {
      table: "Products",
      name: "Cards",
      type: "gallery",
      config: { titleColumn: "produit" },
    },
    {
      table: "Products",
      name: "Add a product",
      type: "form",
      config: {
        form: {
          title: "Add a product",
          fields: [
            { column: "produit", required: true },
            { column: "reference", required: true },
            { column: "stock" },
            { column: "prix" },
          ],
        },
      },
    },
  ],
  viewSettings: [
    {
      table: "Products",
      view: "Grid",
      patch: {
        description: "Stock against the reorder point.",
        color: {
          mode: "rules",
          rules: [{ filter: when("a_commander", "is", true), color: "yellow" }],
        },
        format: [
          {
            filter: when("a_commander", "is", true),
            fields: ["stock", "a_commander"],
            style: { fill: "yellow", bold: true },
          },
        ],
      },
    },
  ],
  roles: { reader: "reader" },
  readerRules: [{ table: "Products", rows: when("a_commander", "is", true) }],
  dashboards: [
    {
      name: "Stock",
      description: "What is in stock, and what to reorder.",
      widgets: [
        {
          title: "Products to reorder",
          kind: "metric",
          table: "Products",
          view: "To reorder",
          size: [6, 2],
          config: { column: "produit", fn: "count_all" },
        },
        {
          title: "Value in stock",
          kind: "metric",
          table: "Products",
          size: [6, 2],
          config: { column: "valeur", fn: "sum" },
        },
        {
          title: "Spread of stock",
          kind: "chart",
          table: "Products",
          config: { column: "stock", chartType: "histogram", bins: 4 },
        },
        {
          title: "Value by product",
          kind: "chart",
          table: "Products",
          config: {
            groupBy: "produit",
            chartType: "bar",
            column: "valeur",
            fn: "sum",
          },
        },
      ],
    },
  ],
  automations: (ids) => [
    {
      table: "Products",
      name: "What to reorder, each morning",
      trigger: {
        type: "schedule",
        every: "day",
        at: "09:00",
        timeZone: "UTC",
      },
      actions: [
        {
          type: "for_each",
          tableId: ids.table("Products"),
          filter: when("a_commander", "is", true),
          limit: 20,
          actions: [
            {
              type: "notify",
              users: [ids.person("owner"), ids.person("editor")],
              message: "{{produit}}: {{stock}} left, reorder at {{seuil}}.",
            },
          ],
        },
      ],
    },
  ],
};

const ISSUES: BaseUses = {
  template: shipped("bugs"),
  folder: { name: "Support", tables: ["Tickets"] },
  fields: [
    {
      table: "Tickets",
      field: {
        name: "severe",
        label: "Severe",
        fieldType: "formula",
        formulaSource: '{Severity} = "Critical"',
      },
    },
    {
      table: "Tickets",
      field: {
        name: "acknowledge",
        label: "Acknowledge",
        fieldType: "button",
        config: { button: { label: "Acknowledge", action: "run_automation" } },
      },
    },
  ],
  cells: [
    {
      table: "Tickets",
      rows: (ids) => ({
        "CSV export is empty": {
          gravite: "Critical",
          responsable: [ids.person("editor")],
        },
      }),
    },
  ],
  circuits: [
    {
      table: "Tickets",
      shipped: "dual_approval",
      steps: stepsByRow({ "CSV export is empty": ONCE }),
    },
  ],
  views: [
    {
      table: "Tickets",
      name: "Cards",
      type: "gallery",
      config: { titleColumn: "titre", colorColumn: "gravite" },
    },
  ],
  viewSettings: [
    {
      table: "Tickets",
      view: "Grid",
      patch: {
        description: "Issues, grouped by severity.",
        groupBy: [{ column: "gravite", direction: "asc" }],
        format: [
          {
            filter: when("gravite", "is", "Critical"),
            fields: "row",
            style: { fill: "red" },
          },
        ],
      },
    },
  ],
  roles: { approver: "owner" },
  comments: [
    {
      table: "Tickets",
      row: "CSV export is empty",
      thread: [
        { by: "commenter", says: "Reproduced on the second try." },
        { by: "editor", says: "The fix waits for its second approval." },
      ],
    },
  ],
  automations: (ids) => [
    {
      table: "Tickets",
      name: "An issue is acknowledged",
      trigger: { type: "button", column: "acknowledge" },
      actions: [
        { type: "update_record", values: { statut: "Investigating" } },
        {
          type: "notify",
          users: [ids.person("editor")],
          message: "{{titre}} is being looked at.",
        },
      ],
    },
  ],
  links: [{ view: ["Tickets", "Report an issue"] }],
};

const EVENTS: BaseUses = {
  template: shipped("events"),
  folder: { name: "Programme", tables: ["Venues", "Sessions", "Attendees"] },
  fields: [
    { table: "Venues", field: coordinate("lat", "Latitude") },
    { table: "Venues", field: coordinate("lon", "Longitude") },
  ],
  cells: [
    {
      table: "Venues",
      rows: () => ({
        "Main hall": { lat: 45.76, lon: 4.84 },
        "Workshop room": { lat: 45.77, lon: 4.85 },
      }),
    },
  ],
  views: [
    {
      table: "Venues",
      name: "Map",
      type: "map",
      config: { latitudeColumn: "lat", longitudeColumn: "lon" },
    },
    {
      table: "Venues",
      name: "Cards",
      type: "gallery",
      config: { titleColumn: "nom", cardFields: ["ville", "capacite"] },
    },
    {
      table: "Sessions",
      name: "By format",
      type: "kanban",
      config: { stackColumn: "format" },
    },
    {
      table: "Sessions",
      name: "Timeline",
      type: "timeline",
      config: { startColumn: "debut", endColumn: "fin" },
    },
    {
      table: "Attendees",
      name: "By ticket",
      type: "kanban",
      config: { stackColumn: "billet" },
    },
  ],
  roles: { contributor: "contributor" },
  dashboards: [
    {
      name: "Programme",
      description: "Sessions by format, and each of them.",
      widgets: [
        {
          title: "Sessions",
          kind: "metric",
          table: "Sessions",
          size: [6, 2],
          config: { column: "titre", fn: "count_all" },
        },
        {
          title: "Attendees",
          kind: "metric",
          table: "Attendees",
          size: [6, 2],
          config: { column: "nom", fn: "count_all" },
        },
        {
          title: "Sessions by format",
          kind: "chart",
          table: "Sessions",
          config: { groupBy: "format", chartType: "pie" },
        },
        {
          title: "The sessions",
          kind: "view_embed",
          table: "Sessions",
          view: "Calendar",
        },
      ],
    },
  ],
  links: [{ view: ["Attendees", "Register"] }],
  feeds: [["Sessions", "Calendar"]],
};

const HIRING: BaseUses = {
  template: shipped("hiring"),
  folder: { name: "Recruiting", tables: ["Positions", "Candidates"] },
  circuits: [
    {
      table: "Candidates",
      shipped: "dual_approval",
      steps: stepsByRow({ "Léa Bernard": TWICE, "Hugo Petit": ONCE }),
    },
  ],
  views: [
    {
      table: "Candidates",
      name: "Cards",
      type: "gallery",
      config: { titleColumn: "nom" },
    },
    {
      table: "Candidates",
      name: "Calendar",
      type: "calendar",
      config: { startColumn: "candidature" },
    },
  ],
  roles: {
    approver: "owner",
    contributor: "contributor",
    reader: "reader",
  },
};

const EVERY_FIELD: BaseUses = {
  template: FIELD_TYPES_BASE,
  folder: { name: "Catalog", tables: ["Kinds", "Places", "Records"] },
  fields: [
    { table: "Places", field: coordinate("lat", "Latitude") },
    { table: "Places", field: coordinate("lon", "Longitude") },
    {
      table: "Records",
      field: {
        name: "mark",
        label: "Mark done",
        fieldType: "button",
        config: { button: { label: "Mark done", action: "run_automation" } },
      },
    },
  ],
  cells: [
    {
      table: "Places",
      rows: () => ({
        "North quay": { lat: 47.21, lon: -1.55 },
        "Mill yard": { lat: 47.24, lon: -1.52 },
        "Hill station": { lat: 47.18, lon: -1.58 },
        "Canal lock": { lat: 47.22, lon: -1.49 },
      }),
    },
    {
      table: "Records",
      rows: (ids) =>
        Object.fromEntries(
          Array.from({ length: 6 }, (_, index) => [
            `Record ${index + 1}`,
            { assignee: [ids.person(index % 2 === 0 ? "owner" : "editor")] },
          ]),
        ),
    },
  ],
  circuits: [
    {
      table: "Records",
      ...REVIEW,
      // The closed ones went the whole way.
      steps: stepsByRow({
        "Record 3": REVIEWED,
        "Record 6": REVIEWED,
        "Record 2": SENT,
      }),
    },
    {
      table: "Places",
      shipped: "dual_approval",
      steps: stepsByRow({
        "North quay": TWICE,
        "Mill yard": ONCE,
        "Hill station": SENT,
      }),
    },
  ],
  views: [
    {
      table: "Records",
      name: "Tree",
      type: "list",
      config: { parentColumn: "under" },
    },
    {
      table: "Records",
      name: "Map",
      type: "map",
      config: { placeColumn: "where" },
    },
    {
      table: "Records",
      name: "Open or done",
      type: "grid",
      config: {
        filter: {
          conjunction: "or",
          conditions: [
            { column: "state", op: "is", value: "Open" },
            { column: "done", op: "is", value: true },
          ],
        },
      },
    },
    {
      table: "Records",
      name: "Assigned to me",
      type: "grid",
      config: { filter: when("assignee", "has_any_of", ["me"]) },
    },
    {
      table: "Places",
      name: "By coordinates",
      type: "map",
      config: { latitudeColumn: "lat", longitudeColumn: "lon" },
    },
  ],
  viewSettings: [
    {
      table: "Records",
      view: "Grid",
      patch: {
        description: "Every kind of field, on six rows.",
        sort: [{ column: "title", direction: "asc" }],
        format: [
          {
            filter: when("amount", "gt", 14),
            fields: ["amount"],
            style: { fill: "blue", size: "large" },
          },
        ],
      },
    },
  ],
  roles: { approver: "owner" },
  dashboards: [
    {
      name: "Records",
      description: "Amounts, and the records themselves.",
      widgets: [
        {
          title: "Records",
          kind: "metric",
          table: "Records",
          size: [6, 2],
          config: { column: "title", fn: "count_all" },
        },
        {
          title: "Time spent",
          kind: "metric",
          table: "Records",
          size: [6, 2],
          config: { column: "spent", fn: "sum" },
        },
        {
          title: "Amounts by day",
          kind: "chart",
          table: "Records",
          config: {
            groupBy: "on_day",
            chartType: "line",
            period: "day",
            column: "amount",
            fn: "sum",
          },
        },
        {
          title: "Mean amount by state",
          kind: "chart",
          table: "Records",
          config: {
            groupBy: "state",
            chartType: "bar_horizontal",
            column: "amount",
            fn: "avg",
          },
        },
        {
          title: "The records",
          kind: "view_embed",
          table: "Records",
          view: "Cards",
          size: [12, 4],
        },
      ],
    },
  ],
  automations: (ids) => [
    {
      table: "Records",
      name: "A record is marked done",
      trigger: { type: "button", column: "mark" },
      actions: [
        { type: "update_record", values: { done: "true" } },
        {
          type: "notify",
          users: [ids.person("owner")],
          message: "{{title}} is done.",
        },
      ],
    },
  ],
};

export const OPERATIONS: readonly BaseUses[] = [
  CRM,
  PROJECTS,
  INVENTORY,
  ISSUES,
  EVENTS,
  HIRING,
  EVERY_FIELD,
];
