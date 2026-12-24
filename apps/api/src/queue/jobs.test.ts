import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from "kysely";
import { describe, expect, it } from "vitest";
import {
  addJob,
  addJobs,
  type SqlExecutor,
  TASK_ATTEMPTS,
  TASKS,
} from "./jobs.js";

/** A database that answers nothing, and keeps what it was sent. */
function recording() {
  const sent: (readonly unknown[])[] = [];
  const db = new Kysely<never>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => new DummyDriver(),
      createIntrospector: (db) => new PostgresIntrospector(db),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
    log: (event) => {
      if (event.level === "query") sent.push(event.query.parameters);
    },
  });
  return { db: db as unknown as SqlExecutor, sent };
}

describe("the attempts of a queued task", () => {
  it("are its table's, whoever queues it", async () => {
    const { db, sent } = recording();
    await addJob(db, TASKS.backupEnded, { runId: "r" });
    await addJob(db, TASKS.automationRun, { automationId: "a" });
    // identifier, payload, run_at, max_attempts, …
    expect(sent.map((parameters) => parameters[3])).toEqual([3, 1]);
  });

  it("are each job's own in a list", async () => {
    const { db, sent } = recording();
    await addJobs(db, [
      { task: TASKS.webhooksEvent, payload: {} },
      { task: TASKS.rowEvents, payload: {} },
    ]);
    const specs = JSON.parse(String(sent[0]?.[0])) as {
      max_attempts: number;
    }[];
    expect(specs.map((spec) => spec.max_attempts)).toEqual([5, 10]);
  });

  it("leave no task to the queue's own count of 25", async () => {
    const tasks: readonly string[] = Object.values(TASKS);
    for (const [task, attempts] of Object.entries(TASK_ATTEMPTS)) {
      expect(tasks).toContain(task);
      expect(attempts).toBeGreaterThanOrEqual(1);
      expect(attempts).toBeLessThanOrEqual(10);
    }
    // A task the crontab alone runs has no number: it cannot be queued.
    // @ts-expect-error not a task a request queues
    await addJob(recording().db, TASKS.purge, {});
  });
});

describe("the turn of a queued task", () => {
  it("is after its lane's other work for a mail, whoever queues it", async () => {
    const { db, sent } = recording();
    await addJob(db, TASKS.personMail, {});
    await addJob(db, TASKS.backupEnded, { runId: "r" });
    // …, job_key, job_key_mode, queue_name, priority
    expect(sent.map((parameters) => parameters[7])).toEqual([1, null]);
    await addJobs(db, [
      { task: TASKS.personMail, payload: {} },
      { task: TASKS.operatorMail, payload: {} },
    ]);
    const specs = JSON.parse(String(sent[2]?.[0])) as { priority?: number }[];
    expect(specs.map((spec) => spec.priority)).toEqual([1, undefined]);
  });

  it("is after an import someone waits for, for a file followed", async () => {
    const { db, sent } = recording();
    await addJob(db, TASKS.automationImport, { automationId: "a" });
    await addJob(db, TASKS.productJob, { jobId: "j" });
    await addJob(db, TASKS.automationRun, { automationId: "a" });
    expect(sent.map((parameters) => parameters[7])).toEqual([1, null, null]);
  });
});
