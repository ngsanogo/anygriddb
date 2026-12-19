/**
 * Fills an instance that has no account yet for someone trying it
 * (`anygriddb demo`, docker/compose.demo.yml): two people, and two bases
 * whose rows went through what AnyGridDB records of them.
 */
import { AppError, type BaseTemplate } from "@anygriddb/core";
import type { Database } from "@anygriddb/db";
import { hasAccounts } from "../admin.js";
import { hashPassword } from "../auth/argon2.js";
import { assertPasswordPolicy } from "../auth/password-policy.js";
import { accountFromSignup } from "../auth/signup-requests.js";
import { setTableAcl } from "../data/acl.js";
import { addComment } from "../data/comments.js";
import { applyTemplate } from "../data/data-ops.js";
import { loadEngine } from "../data/engine.js";
import { grantMember, splitBaseRole } from "../data/members.js";
import { readPage, transitionRow, updateRows } from "../data/rows.js";
import { insertBase } from "../data/schema-ops.js";
import { readSettings, writeSettings } from "../settings.js";
import {
  CORRECTED,
  DEMO_BASE,
  SAMPLE_COUNT,
  type SampleStep,
  sampleStep,
} from "./content.js";
import {
  CONDITION_COUNT,
  CORRECTED_FINDING,
  OBSERVATION_BASE,
  conditionStep,
} from "./observations.js";

/** Who signs in to a demo: its owner, and someone shown less of it. */
export const DEMO_PEOPLE = {
  owner: { email: "demo@example.org", displayName: "Demo" },
  reader: { email: "reader@example.org", displayName: "Reader" },
} as const;

/** What a row of each step took to be there. */
const STEPS: Record<SampleStep, readonly string[]> = {
  draft: [],
  submitted: ["submit"],
  locked: ["submit", "lock"],
  signed: ["submit", "lock", "sign"],
};

const SOURCE = "demo";

async function makePeople(
  db: Database,
  password: string,
): Promise<{ owner: string; reader: string }> {
  const settings = await readSettings(db);
  for (const { email } of Object.values(DEMO_PEOPLE)) {
    assertPasswordPolicy(password, settings, email);
  }
  const passwordHash = await hashPassword(password);
  const make = (person: (typeof DEMO_PEOPLE)["owner" | "reader"]) =>
    accountFromSignup(db, { ...person, passwordHash, isAdmin: false });
  return {
    owner: await make(DEMO_PEOPLE.owner),
    reader: await make(DEMO_PEOPLE.reader),
  };
}

/** The rows' ids, in the order their codes write them. */
async function rowIds(
  db: Database,
  tableId: string,
  count: number,
): Promise<string[]> {
  const { engine } = await loadEngine(db, tableId, () => true);
  const page = await readPage(
    db,
    engine,
    {
      sort: [{ column: "code", direction: "asc" }],
      fields: ["code"],
      limit: count,
      offset: 0,
      timeZone: "UTC",
    },
    { total: false },
  );
  return page.rows.map((row) => row.id);
}

/**
 * Someone who reads the base, and every field of one table but the one
 * named: a rule narrows a role on a table, not one on the whole base.
 */
async function showReader(
  db: Database,
  owner: string,
  reader: string,
  baseId: string,
  tableId: string,
  hidden: string,
): Promise<void> {
  await grantMember(db, owner, {
    baseId,
    email: DEMO_PEOPLE.reader.email,
    role: "viewer",
  });
  await splitBaseRole(db, owner, { baseId, userId: reader });
  const { engine } = await loadEngine(db, tableId, () => true);
  await setTableAcl(db, owner, {
    userId: reader,
    tableId,
    rowFilter: null,
    // A field a rule does not name is hidden too.
    columns: engine.table.columns.map(({ name }) => ({
      column: name,
      access: name === hidden ? "hide" : "read",
    })),
  });
}

/** A base of the demo, and what happened to the rows of one of its tables. */
interface DemoBase {
  template: BaseTemplate;
  /** The table whose rows went along the circuit, and how many it has. */
  table: string;
  count: number;
  stepOf: (index: number) => SampleStep;
  /** What the signatures say. */
  meaning: string;
  correction: {
    row: number;
    values: Record<string, string | number>;
    reason: string;
    comment: string;
  };
  /** The one field its reader is never shown. */
  hidden: { table: string; field: string };
}

async function fillBase(
  db: Database,
  owner: string,
  reader: string,
  demo: DemoBase,
): Promise<void> {
  const { template, correction, hidden } = demo;
  const { id: baseId } = await insertBase(db, owner, {
    name: template.name,
    description: template.description,
  });
  const tableIds = await applyTemplate(db, owner, baseId, template);
  const idOf = (key: string) =>
    tableIds[template.tables.findIndex((table) => table.key === key)];
  const tableId = idOf(demo.table);
  const hiddenIn = idOf(hidden.table);
  if (!tableId || !hiddenIn) throw new AppError("no_row");

  const ids = await rowIds(db, tableId, demo.count);
  const { engine, rows } = await loadEngine(db, tableId, () => true);
  const table = rows.tables.find((item) => item.id === tableId);
  const corrected = ids[correction.row];
  if (!table || !corrected) throw new AppError("no_row");
  // A correction made before its row is locked, with its reason: what the
  // row's history is for.
  await updateRows(
    db,
    engine,
    {
      userId: owner,
      tableId,
      physicalName: table.physicalName,
      baseId,
      reason: correction.reason,
      source: SOURCE,
    },
    [{ rowId: corrected, values: correction.values }],
  );
  for (const [index, rowId] of ids.entries()) {
    for (const transitionKey of STEPS[demo.stepOf(index)]) {
      await transitionRow(db, {
        userId: owner,
        role: "owner",
        table,
        rowId,
        transitionKey,
        ...(transitionKey === "sign" ? { meaning: demo.meaning } : {}),
        source: SOURCE,
      });
    }
  }
  await showReader(db, owner, reader, baseId, hiddenIn, hidden.field);
  await addComment(db, {
    tableId,
    rowId: corrected,
    authorId: owner,
    body: correction.comment,
  });
}

/**
 * An instance that has an account is never touched: one filled before is
 * `kept` as it was left, any other is `in_use`.
 */
export async function fillDemo(
  db: Database,
  password: string,
): Promise<"filled" | "kept" | "in_use"> {
  if (await hasAccounts(db)) {
    const demo = await db
      .selectFrom("users")
      .select("id")
      .where("email", "=", DEMO_PEOPLE.owner.email)
      .executeTakeFirst();
    return demo ? "kept" : "in_use";
  }
  const { owner, reader } = await makePeople(db, password);
  // An owner is asked for a second factor by default, before anything
  // else: a demo would open on its enrolment. Administration asks it still.
  await writeSettings(db, owner, { mfaScope: "admins" });

  await fillBase(db, owner, reader, {
    template: DEMO_BASE,
    table: "samples",
    count: SAMPLE_COUNT,
    stepOf: sampleStep,
    meaning: "Results approved",
    correction: {
      row: CORRECTED.sample,
      values: { nitrates: CORRECTED.read },
      reason: "Typed without its decimal point",
      comment: "Read again on the sheet: 8.4, not 84.",
    },
    hidden: { table: "samples", field: "taken_by" },
  });
  await fillBase(db, owner, reader, {
    template: OBSERVATION_BASE,
    table: "conditions",
    count: CONDITION_COUNT,
    stepOf: conditionStep,
    meaning: "Finding confirmed",
    correction: {
      row: CORRECTED_FINDING.condition,
      values: { finding: CORRECTED_FINDING.read },
      reason: "Typed as another finding",
      comment: "Read again on the sheet: heartburn, not gastritis.",
    },
    hidden: { table: "people", field: "born" },
  });
  return "filled";
}
