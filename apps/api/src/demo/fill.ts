/**
 * Fills an instance that has no account yet for someone trying it
 * (`anygriddb demo`, docker/compose.demo.yml): two people, and one base
 * whose rows went through what AnyGridDB records of them.
 */
import { AppError } from "@anygriddb/core";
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

/** The samples' ids, in the order the content writes them. */
async function sampleIds(db: Database, tableId: string): Promise<string[]> {
  const { engine } = await loadEngine(db, tableId, () => true);
  const page = await readPage(
    db,
    engine,
    {
      sort: [{ column: "code", direction: "asc" }],
      fields: ["code"],
      limit: SAMPLE_COUNT,
      offset: 0,
      timeZone: "UTC",
    },
    { total: false },
  );
  return page.rows.map((row) => row.id);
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
  const { id: baseId } = await insertBase(db, owner, {
    name: DEMO_BASE.name,
    description: DEMO_BASE.description,
  });
  const tableIds = await applyTemplate(db, owner, baseId, DEMO_BASE);
  const [samples] = tableIds;
  if (!samples) throw new AppError("no_row");

  const ids = await sampleIds(db, samples);
  const { engine, rows } = await loadEngine(db, samples, () => true);
  const table = rows.tables.find((item) => item.id === samples);
  const corrected = ids[CORRECTED.sample];
  if (!table || !corrected) throw new AppError("no_row");
  // A correction made before its row is locked, with its reason: what the
  // row's history is for.
  await updateRows(
    db,
    engine,
    {
      userId: owner,
      tableId: table.id,
      physicalName: table.physicalName,
      baseId,
      reason: "Typed without its decimal point",
      source: SOURCE,
    },
    [{ rowId: corrected, values: { nitrates: CORRECTED.read } }],
  );
  for (const [index, rowId] of ids.entries()) {
    for (const transitionKey of STEPS[sampleStep(index)]) {
      await transitionRow(db, {
        userId: owner,
        role: "owner",
        table,
        rowId,
        transitionKey,
        ...(transitionKey === "sign" ? { meaning: "Results approved" } : {}),
        source: SOURCE,
      });
    }
  }

  // Someone who reads the tables, and never who took a sample: a rule
  // narrows a role on a table, not one on the whole base.
  await grantMember(db, owner, {
    baseId,
    email: DEMO_PEOPLE.reader.email,
    role: "viewer",
  });
  await splitBaseRole(db, owner, { baseId, userId: reader });
  await setTableAcl(db, owner, {
    userId: reader,
    tableId: samples,
    rowFilter: null,
    // A field a rule does not name is hidden too.
    columns: engine.table.columns.map(({ name }) => ({
      column: name,
      access: name === "taken_by" ? "hide" : "read",
    })),
  });
  await addComment(db, {
    tableId: samples,
    rowId: corrected,
    authorId: owner,
    body: "Read again on the sheet: 8.4, not 84.",
  });
  return "filled";
}
