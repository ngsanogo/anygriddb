import type { ColumnDefinition } from "./schemas";

/**
 * Built-in base templates. Labels are English, the interface's source
 * language, and are written in the asker's language when a base is made
 * from one (`localizeTemplate`). Relations name their target table by
 * key; lookups and rollups name a link's inverse column, which keeps its
 * name in every language.
 */
/**
 * A day counted from the one a base is made from its template: 0 that
 * day, 7 a week later, -3 three days before; `at` gives it a time, in
 * UTC. A template that carried dates of its own showed, months on, a
 * calendar with nothing on its page and tasks that were all overdue.
 */
type TemplateDay = { day: number; at?: string };

/** What a sample row holds as it is written, and once its days are dates. */
type PlainValue = string | number | boolean | string[] | null;
type TemplateValue = PlainValue | TemplateDay;

type TemplateTable<Value> = {
  key: string;
  name: string;
  columns: ColumnDefinition[];
  rows?: Array<Record<string, Value>>;
  views?: Array<{
    name: string;
    viewType: "grid" | "kanban" | "calendar" | "gallery" | "timeline" | "form";
    config?: Record<string, unknown>;
  }>;
};

type TemplateLink = {
  from: string;
  to: string;
  label: string;
  inverseLabel: string;
  /**
   * The link's column names, whatever language its labels are written
   * in: rollups name the inverse one.
   */
  name: string;
  inverseName: string;
  multiple: boolean;
  /** Row links as pairs of row positions in `from` and `to`. */
  rows?: Array<[number, number]>;
};

type TemplateComputed = {
  table: string;
  label: string;
  relation: string;
  target: string;
  fn?: "count" | "sum" | "avg" | "min" | "max" | "concatenate";
};

export type BaseTemplate<Value = TemplateValue> = {
  id: string;
  name: string;
  description: string;
  tables: TemplateTable<Value>[];
  links?: TemplateLink[];
  computed?: TemplateComputed[];
};

/** A day counted from the one the base is made, for a sample row. */
const day = (count: number, at?: string): TemplateDay =>
  at === undefined ? { day: count } : { day: count, at };

function isTemplateDay(value: TemplateValue): value is TemplateDay {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The template as it is made on a given day: each day its rows count
 * from that one becomes the date it names, as a date field keeps one, or
 * the instant when it carries a time.
 */
export function templateOn(
  template: BaseTemplate,
  today: Date,
): BaseTemplate<PlainValue> {
  const dated = (value: TemplateDay): string => {
    const date = new Date(
      Date.UTC(
        today.getUTCFullYear(),
        today.getUTCMonth(),
        today.getUTCDate() + value.day,
      ),
    )
      .toISOString()
      .slice(0, 10);
    return value.at === undefined ? date : `${date}T${value.at}:00.000Z`;
  };
  return {
    ...template,
    tables: template.tables.map(({ rows, ...table }) => ({
      ...table,
      ...(rows
        ? {
            rows: rows.map((row) =>
              Object.fromEntries(
                Object.entries(row).map(([name, value]) => [
                  name,
                  isTemplateDay(value) ? dated(value) : value,
                ]),
              ),
            ),
          }
        : {}),
    })),
  };
}

const STATUS = (names: string[]) => ({
  options: names.map((name, index) => ({
    name,
    color: (["gray", "blue", "yellow", "green", "red", "purple"] as const)[
      index % 6
    ],
  })),
});

export const BASE_TEMPLATES: readonly BaseTemplate[] = [
  {
    id: "crm",
    name: "CRM",
    description: "Companies, contacts, and deals, with a kanban pipeline.",
    tables: [
      {
        key: "companies",
        name: "Companies",
        columns: [
          { name: "name", label: "Name", fieldType: "text" },
          {
            name: "industry",
            label: "Industry",
            fieldType: "single_select",
            config: STATUS(["Industry", "Services", "Public", "Retail"]),
          },
          { name: "website", label: "Website", fieldType: "url" },
          { name: "city", label: "City", fieldType: "text" },
        ],
        rows: [
          {
            name: "Acme",
            industry: "Industry",
            website: "https://acme.example",
            city: "Lyon",
          },
          {
            name: "Boreal",
            industry: "Services",
            website: "https://boreal.example",
            city: "Nantes",
          },
          { name: "City of Sète", industry: "Public", city: "Sète" },
        ],
      },
      {
        key: "contacts",
        name: "Contacts",
        columns: [
          { name: "name", label: "Name", fieldType: "text" },
          { name: "email", label: "Email", fieldType: "email" },
          { name: "phone", label: "Phone", fieldType: "phone" },
          { name: "role", label: "Role", fieldType: "text" },
        ],
        rows: [
          {
            name: "Inès Martin",
            email: "ines@acme.example",
            role: "Purchasing",
          },
          {
            name: "Paul Durand",
            email: "paul@boreal.example",
            role: "Executive",
          },
        ],
      },
      {
        key: "deals",
        name: "Deals",
        columns: [
          { name: "title", label: "Title", fieldType: "text" },
          {
            name: "amount",
            label: "Amount",
            fieldType: "number",
            config: {
              number: { style: "currency", currency: "EUR", precision: 0 },
            },
          },
          {
            name: "stage",
            label: "Stage",
            fieldType: "single_select",
            config: STATUS([
              "Prospect",
              "Qualified",
              "Proposal",
              "Won",
              "Lost",
            ]),
          },
          {
            name: "expected_close",
            label: "Expected close",
            fieldType: "date",
          },
          {
            name: "probability",
            label: "Probability",
            fieldType: "number",
            config: { number: { style: "percent", precision: 0 } },
          },
          {
            name: "weighted_amount",
            label: "Weighted amount",
            fieldType: "formula",
            formulaSource: "ROUND({Amount} * {Probability} / 100, 0)",
            config: {
              number: { style: "currency", currency: "EUR", precision: 0 },
            },
          },
        ],
        rows: [
          {
            title: "Production line",
            amount: 48000,
            stage: "Proposal",
            expected_close: day(4),
            probability: 60,
          },
          {
            title: "Annual audit",
            amount: 12000,
            stage: "Qualified",
            expected_close: day(35),
            probability: 40,
          },
          {
            title: "Citizen portal",
            amount: 30000,
            stage: "Won",
            expected_close: day(-20),
            probability: 100,
          },
        ],
        views: [
          {
            name: "Pipeline",
            viewType: "kanban",
            config: { stackColumn: "stage" },
          },
          {
            name: "Due dates",
            viewType: "calendar",
            config: { startColumn: "expected_close" },
          },
        ],
      },
    ],
    links: [
      {
        from: "contacts",
        to: "companies",
        label: "Company",
        inverseLabel: "Contacts",
        name: "company",
        inverseName: "contacts",
        multiple: false,
        rows: [
          [0, 0],
          [1, 1],
        ],
      },
      {
        from: "deals",
        to: "companies",
        label: "Company",
        inverseLabel: "Deals",
        name: "company",
        inverseName: "deals",
        multiple: false,
        rows: [
          [0, 0],
          [1, 1],
          [2, 2],
        ],
      },
    ],
    computed: [
      {
        table: "companies",
        label: "Total amount",
        relation: "deals",
        target: "amount",
        fn: "sum",
      },
    ],
  },
  {
    id: "projects",
    name: "Project management",
    description: "Projects and tasks, with a timeline and a status board.",
    tables: [
      {
        key: "projects",
        name: "Projects",
        columns: [
          { name: "name", label: "Name", fieldType: "text" },
          { name: "start", label: "Start", fieldType: "date" },
          { name: "end", label: "End", fieldType: "date" },
          {
            name: "status",
            label: "Status",
            fieldType: "single_select",
            config: STATUS(["Not started", "In progress", "Completed"]),
          },
        ],
        rows: [
          {
            name: "Website redesign",
            start: day(-18),
            end: day(28),
            status: "In progress",
          },
          {
            name: "Data migration",
            start: day(11),
            end: day(100),
            status: "Not started",
          },
        ],
        views: [
          {
            name: "Timeline",
            viewType: "timeline",
            config: { startColumn: "start", endColumn: "end" },
          },
        ],
      },
      {
        key: "tasks",
        name: "Tasks",
        columns: [
          { name: "task", label: "Task", fieldType: "text" },
          {
            name: "status",
            label: "Status",
            fieldType: "single_select",
            config: STATUS(["To do", "In progress", "In review", "Done"]),
          },
          { name: "due_date", label: "Due date", fieldType: "date" },
          { name: "estimation", label: "Estimate (h)", fieldType: "number" },
          {
            name: "priority",
            label: "Priority",
            fieldType: "rating",
            config: { ratingMax: 3 },
          },
        ],
        rows: [
          {
            task: "Mockups",
            status: "Done",
            due_date: day(-10),
            estimation: 16,
            priority: 3,
          },
          {
            task: "Integration",
            status: "In progress",
            due_date: day(8),
            estimation: 40,
            priority: 2,
          },
          {
            task: "Acceptance testing",
            status: "To do",
            due_date: day(22),
            estimation: 12,
            priority: 2,
          },
        ],
        views: [
          {
            name: "Board",
            viewType: "kanban",
            config: { stackColumn: "status" },
          },
        ],
      },
    ],
    links: [
      {
        from: "tasks",
        to: "projects",
        label: "Project",
        inverseLabel: "Tasks",
        name: "project",
        inverseName: "tasks",
        multiple: false,
        rows: [
          [0, 0],
          [1, 0],
          [2, 0],
        ],
      },
    ],
    computed: [
      {
        table: "projects",
        label: "Workload (h)",
        relation: "tasks",
        target: "estimation",
        fn: "sum",
      },
      {
        table: "projects",
        label: "Task count",
        relation: "tasks",
        target: "task",
        fn: "count",
      },
    ],
  },
  {
    id: "inventory",
    name: "Inventory",
    description: "Products, suppliers, and reorder points.",
    tables: [
      {
        key: "suppliers",
        name: "Suppliers",
        columns: [
          { name: "name", label: "Name", fieldType: "text" },
          { name: "email", label: "Email", fieldType: "email" },
          { name: "lead_time", label: "Lead time (days)", fieldType: "number" },
        ],
        rows: [
          {
            name: "Central Office Supply",
            email: "orders@papeterie.example",
            lead_time: 5,
          },
        ],
      },
      {
        key: "products",
        name: "Products",
        columns: [
          { name: "product", label: "Product", fieldType: "text" },
          {
            name: "reference",
            label: "SKU",
            fieldType: "text",
            unique: true,
          },
          { name: "stock", label: "Stock", fieldType: "number" },
          {
            name: "reorder_point",
            label: "Reorder point",
            fieldType: "number",
          },
          {
            name: "unit_price",
            label: "Unit price",
            fieldType: "number",
            config: {
              number: { style: "currency", currency: "EUR", precision: 2 },
            },
          },
          {
            name: "to_reorder",
            label: "Reorder",
            fieldType: "formula",
            formulaSource: "{Stock} < {Reorder point}",
          },
          {
            name: "stock_value",
            label: "Stock value",
            fieldType: "formula",
            formulaSource: "{Stock} * {Unit price}",
            config: {
              number: { style: "currency", currency: "EUR", precision: 2 },
            },
          },
        ],
        rows: [
          {
            product: "A4 paper ream",
            reference: "PAP-A4",
            stock: 12,
            reorder_point: 20,
            unit_price: 4.9,
          },
          {
            product: "Blue pens",
            reference: "STY-BL",
            stock: 140,
            reorder_point: 50,
            unit_price: 0.6,
          },
        ],
      },
    ],
    links: [
      {
        from: "products",
        to: "suppliers",
        label: "Supplier",
        inverseLabel: "Products",
        name: "supplier",
        inverseName: "products",
        multiple: false,
        rows: [
          [0, 0],
          [1, 0],
        ],
      },
    ],
  },
  {
    id: "bugs",
    name: "Issue tracking",
    description: "Tickets with severity, assignee, and a report form.",
    tables: [
      {
        key: "tickets",
        name: "Tickets",
        columns: [
          { name: "title", label: "Title", fieldType: "text" },
          { name: "description", label: "Description", fieldType: "long_text" },
          {
            name: "severity",
            label: "Severity",
            fieldType: "single_select",
            config: STATUS(["Minor", "Major", "Critical"]),
          },
          {
            name: "status",
            label: "Status",
            fieldType: "single_select",
            config: STATUS(["New", "Investigating", "Fixed", "Closed"]),
          },
          { name: "assignee", label: "Assignee", fieldType: "user" },
          {
            name: "reported_on",
            label: "Reported on",
            fieldType: "created_time",
          },
          { name: "number", label: "No.", fieldType: "autonumber" },
        ],
        rows: [
          {
            title: "CSV export is empty",
            severity: "Major",
            status: "Investigating",
          },
          {
            title: "Typo on the home page",
            severity: "Minor",
            status: "New",
          },
        ],
        views: [
          {
            name: "By status",
            viewType: "kanban",
            config: { stackColumn: "status" },
          },
          {
            name: "Report an issue",
            viewType: "form",
            config: {
              form: {
                title: "Report an issue",
                fields: [
                  { column: "title", required: true },
                  { column: "description" },
                  { column: "severity" },
                ],
              },
            },
          },
        ],
      },
    ],
  },
  {
    id: "events",
    name: "Events",
    description:
      "Sessions on a calendar, their venues, and a form where attendees register.",
    tables: [
      {
        key: "sessions",
        name: "Sessions",
        columns: [
          { name: "title", label: "Title", fieldType: "text" },
          { name: "start", label: "Start", fieldType: "datetime" },
          { name: "end", label: "End", fieldType: "datetime" },
          {
            name: "format",
            label: "Format",
            fieldType: "single_select",
            config: STATUS(["Talk", "Workshop", "Panel"]),
          },
        ],
        rows: [
          {
            title: "Opening keynote",
            start: day(1, "08:30"),
            end: day(1, "09:30"),
            format: "Talk",
          },
          {
            title: "Hands-on lab",
            start: day(1, "13:00"),
            end: day(1, "16:00"),
            format: "Workshop",
          },
          {
            title: "Closing panel",
            start: day(2, "15:00"),
            end: day(2, "16:00"),
            format: "Panel",
          },
        ],
        views: [
          {
            name: "Calendar",
            viewType: "calendar",
            config: { startColumn: "start", endColumn: "end" },
          },
        ],
      },
      {
        key: "venues",
        name: "Venues",
        columns: [
          { name: "name", label: "Name", fieldType: "text" },
          { name: "city", label: "City", fieldType: "text" },
          { name: "capacity", label: "Capacity", fieldType: "number" },
        ],
        rows: [
          { name: "Main hall", city: "Lyon", capacity: 300 },
          { name: "Workshop room", city: "Lyon", capacity: 40 },
        ],
      },
      {
        key: "attendees",
        name: "Attendees",
        columns: [
          { name: "name", label: "Name", fieldType: "text" },
          { name: "email", label: "Email", fieldType: "email" },
          {
            name: "ticket",
            label: "Ticket",
            fieldType: "single_select",
            config: STATUS(["Standard", "Student", "Speaker"]),
          },
        ],
        rows: [
          {
            name: "Inès Martin",
            email: "ines.martin@example.org",
            ticket: "Speaker",
          },
          {
            name: "Paul Durand",
            email: "paul.durand@example.org",
            ticket: "Standard",
          },
        ],
        views: [
          {
            name: "Register",
            viewType: "form",
            config: {
              form: {
                title: "Register",
                fields: [
                  { column: "name", required: true },
                  { column: "email", required: true },
                  { column: "ticket" },
                ],
              },
            },
          },
        ],
      },
    ],
    links: [
      {
        from: "sessions",
        to: "venues",
        label: "Venue",
        inverseLabel: "Sessions",
        name: "venue",
        inverseName: "sessions",
        multiple: false,
        rows: [
          [0, 0],
          [1, 1],
          [2, 0],
        ],
      },
      {
        from: "attendees",
        to: "sessions",
        label: "Sessions",
        inverseLabel: "Attendees",
        name: "sessions",
        inverseName: "participants",
        multiple: true,
        rows: [
          [0, 0],
          [0, 2],
          [1, 0],
          [1, 1],
        ],
      },
    ],
    computed: [
      {
        table: "sessions",
        label: "Attendee count",
        relation: "participants",
        target: "name",
        fn: "count",
      },
    ],
  },
  {
    id: "hiring",
    name: "Hiring",
    description:
      "Open positions and their candidates, moved through the stages on a board.",
    tables: [
      {
        key: "positions",
        name: "Positions",
        columns: [
          { name: "title", label: "Position", fieldType: "text" },
          {
            name: "team",
            label: "Team",
            fieldType: "single_select",
            config: STATUS(["Product", "Engineering", "Operations"]),
          },
          { name: "open", label: "Open", fieldType: "boolean" },
        ],
        rows: [
          { title: "Product designer", team: "Product", open: true },
          { title: "Backend engineer", team: "Engineering", open: true },
        ],
      },
      {
        key: "candidates",
        name: "Candidates",
        columns: [
          { name: "name", label: "Name", fieldType: "text" },
          { name: "email", label: "Email", fieldType: "email" },
          {
            name: "stage",
            label: "Stage",
            fieldType: "single_select",
            config: STATUS([
              "Applied",
              "Screening",
              "Interview",
              "Offer",
              "Hired",
              "Declined",
            ]),
          },
          { name: "applied_on", label: "Applied on", fieldType: "date" },
        ],
        rows: [
          {
            name: "Léa Bernard",
            email: "lea.bernard@example.org",
            stage: "Interview",
            applied_on: day(-19),
          },
          {
            name: "Hugo Petit",
            email: "hugo.petit@example.org",
            stage: "Screening",
            applied_on: day(-12),
          },
          {
            name: "Chloé Moreau",
            email: "chloe.moreau@example.org",
            stage: "Applied",
            applied_on: day(-2),
          },
        ],
        views: [
          {
            name: "Pipeline",
            viewType: "kanban",
            config: { stackColumn: "stage" },
          },
        ],
      },
    ],
    links: [
      {
        from: "candidates",
        to: "positions",
        label: "Position",
        inverseLabel: "Candidates",
        name: "position",
        inverseName: "candidates",
        multiple: false,
        rows: [
          [0, 0],
          [1, 1],
          [2, 1],
        ],
      },
    ],
    computed: [
      {
        table: "positions",
        label: "Candidate count",
        relation: "candidates",
        target: "name",
        fn: "count",
      },
    ],
  },
];

export function findTemplate(id: string): BaseTemplate | undefined {
  return BASE_TEMPLATES.find((template) => template.id === id);
}
