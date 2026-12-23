import {
  automationSecretInputSchema,
  filterGap,
  IMPORT_TRIGGERS,
  type AutomationAction,
  type AutomationStep,
  type AutomationTrigger,
  type FilterGroup,
  type ImportFileAction,
} from "@tableurdb/core";

/** A part of an automation that can still be missing. */
export type AutomationPart =
  | "name"
  | "values"
  | "to"
  | "subject"
  | "url"
  | "message"
  | "users"
  | "code"
  | "row"
  | "clock"
  | "fileUrl"
  | "columns"
  | "key"
  | "secretName"
  | "secretHost"
  | "secretValue"
  | "condition";

/**
 * What a part still needs, and where: `at` is the action's place, `a0`
 * for the first, `a1.then0` for the first step of the second's branch,
 * `a1.otherwise0`, `a2.each0` inside a loop, `s0` for the first secret,
 * `t` for the trigger; the name has none.
 */
export type AutomationProblem = { at: string; part: AutomationPart };

/** Actions about the trigger's row, which some triggers have not. */
export const ROW_ACTIONS: ReadonlySet<AutomationAction["type"]> = new Set<
  AutomationAction["type"]
>(["update_record", "delete_record", "branch"]);

/** Triggers that give the actions no row. */
export const ROWLESS: ReadonlySet<AutomationTrigger["type"]> = new Set<
  AutomationTrigger["type"]
>(["schedule", "webhook", "row_deleted"]);

/**
 * Triggers that never had a row: a deleted one still names its people, as
 * the trail kept them.
 */
export const NO_ROW: ReadonlySet<AutomationTrigger["type"]> = new Set<
  AutomationTrigger["type"]
>(["schedule", "webhook"]);

/** Whether an action tells the people its row names, which takes a row. */
function tellsRowPeople(action: AutomationAction): boolean {
  return action.type === "notify" && action.columns !== undefined;
}

/** The key of a problem, as the editor looks it up. */
export function problemKey(at: string, part: AutomationPart): string {
  return at ? `${at}:${part}` : part;
}

/** The id of the control that holds a part, and of its message (`-problem`). */
export function partControl(at: string, part: AutomationPart): string {
  return at
    ? `automation-${at.replaceAll(".", "-")}-${part}`
    : `automation-${part}`;
}

/**
 * Whether the server could read an address an action posts to: HTTPS, a
 * host, nothing it cannot parse. Whether it is public is the server's to
 * say, once it has looked the name up.
 */
export function isPostAddress(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed.startsWith("https://") || !URL.canParse(trimmed)) return false;
  return new URL(trimmed).hostname !== "";
}

/** Whether an address may be read for a file: HTTPS, or a calendar's own. */
function isFileAddress(url: string): boolean {
  return isPostAddress(url.trim().replace(/^webcals?:\/\//i, "https://"));
}

/** What an import of a file at an address still needs. */
function importProblems(
  { url, fields, key }: ImportFileAction,
  at: string,
): AutomationProblem[] {
  const headers = fields.map((field) => field.header.trim());
  const problems: AutomationProblem[] = [];
  if (!isFileAddress(url)) problems.push({ at, part: "fileUrl" });
  if (
    fields.length === 0 ||
    headers.includes("") ||
    new Set(headers).size < headers.length
  ) {
    problems.push({ at, part: "columns" });
  }
  if (!fields.some((field) => field.column === key)) {
    problems.push({ at, part: "key" });
  }
  return problems;
}

function stepProblems(
  step: AutomationStep,
  at: string,
  scripts: boolean,
): AutomationProblem[] {
  const missing = (part: AutomationPart, empty: boolean) =>
    empty ? [{ at, part }] : [];
  switch (step.type) {
    case "update_record":
      // An update that writes nothing is a step left half made.
      return missing("values", Object.keys(step.values).length === 0);
    case "send_email":
      return [
        ...missing("to", !step.to.trim()),
        ...missing("subject", !step.subject.trim()),
      ];
    case "call_webhook":
      return missing("url", !isPostAddress(step.url));
    case "send_slack":
    case "send_teams":
      return [
        ...missing("url", !isPostAddress(step.url)),
        ...missing("message", !step.message.trim()),
      ];
    case "notify":
      return [
        ...missing(
          "users",
          step.users.length === 0 && step.columns === undefined,
        ),
        ...missing("message", !step.message.trim()),
      ];
    case "run_script":
      return missing("code", !scripts);
    case "delete_record":
    case "create_record":
      return [];
  }
}

/**
 * A filter the server reads as written (`filterGap`): a group without a
 * condition, or a condition still waiting for its value, would let every
 * row through, so it is refused.
 */
function filterProblems(
  group: FilterGroup | undefined,
  at: string,
): AutomationProblem[] {
  return group && filterGap(group) ? [{ at, part: "condition" }] : [];
}

/** A secret as the editor holds it: a kept one may leave its value empty. */
export type SecretDraft = {
  name: string;
  host: string;
  value: string;
  kept: boolean;
};

const SECRET = automationSecretInputSchema.shape;

function secretProblems(secrets: readonly SecretDraft[]): AutomationProblem[] {
  const names = secrets.map((secret) => secret.name.trim());
  return secrets.flatMap((secret, index) => {
    const at = `s${String(index)}`;
    const name = names[index] ?? "";
    return [
      ...(SECRET.name.safeParse(name).success && names.indexOf(name) === index
        ? []
        : [{ at, part: "secretName" as const }]),
      ...(SECRET.host.safeParse(secret.host).success
        ? []
        : [{ at, part: "secretHost" as const }]),
      ...(secret.value || secret.kept
        ? []
        : [{ at, part: "secretValue" as const }]),
    ];
  });
}

/**
 * What an automation still needs before the server can keep it, in the
 * order the editor shows it: what the server would otherwise refuse as
 * "invalid input" without saying which part, and an update that writes
 * nothing, and a condition that would let every row through. `scripts`
 * is whether the instance runs scripts.
 */
export function automationProblems(
  draft: {
    name: string;
    trigger?: AutomationTrigger;
    actions: readonly AutomationAction[];
    secrets?: readonly SecretDraft[];
  },
  scripts: boolean,
): AutomationProblem[] {
  const found: AutomationProblem[] = draft.name.trim()
    ? []
    : [{ at: "", part: "name" }];
  if (draft.trigger?.type === "enters_filter") {
    found.push(...filterProblems(draft.trigger.filter, "t"));
  }
  draft.actions.forEach((action, index) => {
    const at = `a${String(index)}`;
    // Nothing else it lacks matters until it has a row to act on.
    if (
      draft.trigger &&
      ((ROWLESS.has(draft.trigger.type) && ROW_ACTIONS.has(action.type)) ||
        (NO_ROW.has(draft.trigger.type) && tellsRowPeople(action)))
    ) {
      found.push({ at, part: "row" });
      return;
    }
    if (action.type === "import_file") {
      if (draft.trigger && !IMPORT_TRIGGERS.has(draft.trigger.type)) {
        found.push({ at, part: "clock" });
        return;
      }
      found.push(...importProblems(action, at));
      return;
    }
    const steps = (list: readonly AutomationStep[], where: string) =>
      list.flatMap((step, place) =>
        stepProblems(step, `${at}.${where}${String(place)}`, scripts),
      );
    if (action.type === "branch") {
      found.push(
        ...filterProblems(action.when, at),
        ...steps(action.then, "then"), // NOSONAR: a stored JSON key holding steps, never a function
        ...steps(action.otherwise ?? [], "otherwise"),
      );
    } else if (action.type === "for_each") {
      found.push(
        ...filterProblems(action.filter, at),
        ...steps(action.actions, "each"),
      );
    } else {
      found.push(...stepProblems(action, at, scripts));
    }
  });
  return [...found, ...secretProblems(draft.secrets ?? [])];
}
