/**
 * Fills an instance that has no account yet for someone trying it
 * (`tableurdb demo`, docker/compose.demo.yml): the people who sign in,
 * and bases whose rows went through what TableurDB records of them.
 */
import type { Database } from "@tableurdb/db";
import { hasAccounts } from "../admin.js";
import { hashPassword } from "../auth/argon2.js";
import { assertPasswordPolicy } from "../auth/password-policy.js";
import { accountFromSignup } from "../auth/signup-requests.js";
import { createWorkspace } from "../data/workspaces.js";
import { GATE_TTL_MS, readSettings, writeSettings } from "../settings.js";
import { fillBase, type Holders } from "./fill-uses.js";
import { LABORATORY } from "./laboratory.js";
import { OPERATIONS } from "./operations.js";
import { DEMO_PEOPLE } from "./people.js";
import type { Person } from "./uses.js";

export { DEMO_PEOPLE };

/** The workspaces of the demo, and the bases each holds. */
const WORKSPACES = [
  {
    name: "Laboratory",
    description: "Water samples, and the findings of a clinic.",
    bases: LABORATORY,
  },
  {
    name: "Operations",
    description: "The product's templates, and a base that uses every field.",
    bases: OPERATIONS,
  },
] as const;

async function makePeople(db: Database, password: string): Promise<Holders> {
  const settings = await readSettings(db);
  for (const { email } of Object.values(DEMO_PEOPLE)) {
    assertPasswordPolicy(password, settings, email);
  }
  const passwordHash = await hashPassword(password);
  const made: Partial<Record<Person, string>> = {};
  for (const [who, person] of Object.entries(DEMO_PEOPLE)) {
    made[who as Person] = await accountFromSignup(db, {
      ...person,
      passwordHash,
      isAdmin: false,
      locale: null,
    });
  }
  return made as Holders;
}

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * An instance that has an account is never touched: one filled before is
 * `kept` as it was left, any other is `in_use`. It answers once the
 * application serves what it set: `wait` is the pause that takes.
 */
export async function fillDemo(
  db: Database,
  password: string,
  wait: (ms: number) => Promise<void> = pause,
): Promise<"filled" | "kept" | "in_use"> {
  if (await hasAccounts(db)) {
    const demo = await db
      .selectFrom("users")
      .select("id")
      .where("email", "=", DEMO_PEOPLE.owner.email)
      .executeTakeFirst();
    return demo ? "kept" : "in_use";
  }
  const holders = await makePeople(db, password);
  const { owner } = holders;
  // An owner is asked for a second factor by default, before anything
  // else: a demo would open on its enrolment. Administration asks it still.
  await writeSettings(db, owner, { mfaScope: "admins" });
  const set = Date.now();
  for (const { bases, ...workspace } of WORKSPACES) {
    const { id } = await createWorkspace(db, owner, workspace);
    for (const uses of bases) {
      await fillBase(db, holders, id, uses, password);
    }
  }
  // The application is another process: it may go on answering with the
  // policy it read just before, for as long as it keeps one. Said ready
  // sooner, the demo sent whoever signed in at once to a second factor.
  await wait(Math.max(0, GATE_TTL_MS - (Date.now() - set)));
  return "filled";
}
