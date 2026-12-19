/**
 * What a base of the demo shows, written by the names a person reads: its
 * tables and views, its people, and a row by its first field. `fill-uses.ts`
 * finds the ids and calls what the app calls.
 */
import type {
  AutomationAction,
  AutomationTrigger,
  BaseTemplate,
  CellValue,
  ColumnDefinition,
  FilterCondition,
  FilterGroup,
  Role,
  UpsertWidgetInput,
  ViewConfig,
  ViewConfigPatch,
  ViewType,
} from "@anygriddb/core";
import type { ComputedInput } from "../data/computed.js";
import type { DEMO_PEOPLE } from "./people.js";

export type Person = keyof typeof DEMO_PEOPLE;

/** The ids of a base being filled, by the names its uses give. */
export interface DemoIds {
  table: (name: string) => string;
  view: (table: string, name: string) => string;
  person: (who: Person) => string;
}

/** A step of a row's circuit: who takes it, and what a signature says. */
export interface CircuitStep {
  key: string;
  by?: Person;
  meaning?: string;
}

export interface BaseUses {
  template: BaseTemplate;
  folder: { name: string; tables: readonly string[] };

  /** Fields the template lacks. */
  fields?: ReadonlyArray<{ table: string; field: ColumnDefinition }>;
  /** What a field of the template is set to besides. */
  settings?: ReadonlyArray<{
    table: string;
    name: string;
    required?: boolean;
    unique?: boolean;
    config?: ColumnDefinition["config"];
  }>;
  relations?: ReadonlyArray<{
    table: string;
    to: string;
    name: string;
    label: string;
    inverseName: string;
    inverseLabel: string;
    kind: "one_to_many" | "many_to_many";
    links: Readonly<Record<string, readonly string[]>>;
  }>;
  cells?: ReadonlyArray<{
    table: string;
    rows: (ids: DemoIds) => Record<string, Record<string, CellValue>>;
  }>;
  computed?: ReadonlyArray<
    { table: string } & Pick<
      ComputedInput,
      "label" | "relation" | "target" | "fn" | "filter"
    >
  >;

  /** A value typed wrong, then corrected with its reason and a comment. */
  correction?: {
    table: string;
    row: string;
    values: Record<string, CellValue>;
    reason: string;
    comment: string;
  };
  /** The shipped circuit a table takes, and the steps its rows took. */
  circuits?: ReadonlyArray<{
    table: string;
    shipped: "compliance" | "simple_review" | "dual_approval";
    /** Steps a validator may take: a shipped circuit names none. */
    validates?: readonly string[];
    steps: (row: string, index: number) => readonly CircuitStep[];
  }>;
  /** A row recorded, then deleted: what the trash is for. */
  trashed?: {
    table: string;
    values: Record<string, CellValue>;
    reason: string;
  };

  views?: ReadonlyArray<{
    table: string;
    name: string;
    type: ViewType;
    config: ViewConfig;
    /** Whose personal view it is; everyone's when absent. */
    of?: Person;
  }>;
  viewSettings?: ReadonlyArray<{
    table: string;
    view: string;
    patch: ViewConfigPatch;
    locked?: boolean;
  }>;

  /** The roles that differ from those each person has on every base. */
  roles?: Partial<Record<Person, Role>>;
  /** What the reader is not shown: a field of a table, or some of its rows. */
  readerRules?: ReadonlyArray<{
    table: string;
    hidden?: string;
    rows?: FilterGroup;
  }>;
  comments?: ReadonlyArray<{
    table: string;
    row: string;
    /** The first starts the thread, the others answer it. */
    thread: ReadonlyArray<{ by: Person; to?: Person; says: string }>;
    resolved?: boolean;
  }>;

  dashboards?: ReadonlyArray<{
    name: string;
    description: string;
    widgets: ReadonlyArray<{
      title: string;
      kind: UpsertWidgetInput["kind"];
      table: string;
      view?: string;
      /** Columns of the twelve it takes, and lines: its kind's own when absent. */
      size?: readonly [w: number, h: number];
      config?: Record<string, unknown>;
    }>;
  }>;
  automations?: (ids: DemoIds) => ReadonlyArray<{
    table: string;
    name: string;
    trigger: AutomationTrigger;
    actions: AutomationAction[];
  }>;

  /** Public links: to a view, or to the whole base when none is named. */
  links?: ReadonlyArray<{
    view?: readonly [table: string, view: string];
    password?: boolean;
    days?: number;
    copy?: boolean;
    embed?: string[];
  }>;
  /** Calendars another application may subscribe to. */
  feeds?: ReadonlyArray<readonly [table: string, view: string]>;
}

/** Steps given to rows by their names; a row left out stays a draft. */
export function stepsByRow(
  steps: Readonly<Record<string, readonly CircuitStep[]>>,
): (row: string) => readonly CircuitStep[] {
  const byRow = new Map(Object.entries(steps));
  return (row) => byRow.get(row) ?? [];
}

/** A filter of one condition. */
export function when(
  column: string,
  op: FilterCondition["op"],
  value: NonNullable<FilterCondition["value"]>,
): FilterGroup {
  return { conjunction: "and", conditions: [{ column, op, value }] };
}
