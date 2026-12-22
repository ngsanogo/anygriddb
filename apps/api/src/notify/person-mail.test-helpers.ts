import type { Database } from "@tableurdb/db";
import { resolveSmtp } from "../integrations/smtp.js";
import type { SmtpConfig } from "../mail.js";
import { TASKS } from "../queue/jobs.js";
import { runJobs } from "../queue/run-once.test-helpers.js";
import { applicationPool } from "../test-database.js";
import { personMailTask } from "./person-mail.js";

/**
 * The mail the queue holds, sent as the instance's worker sends it: every
 * `person_mail` task due on this database, tried once. A test of a notice
 * runs it where the worker would have, or hands `run` to
 * `fakeSmtp().sentBy`, and `next` then runs it while it waits.
 */
export function queuedMail(
  database: { url: string; db: Database },
  smtp: () => SmtpConfig | Promise<SmtpConfig>,
) {
  const pool = applicationPool(database.url, 2);
  const failures: unknown[] = [];
  const tasks = {
    [TASKS.personMail]: personMailTask(async () => ({
      db: database.db,
      smtp: await smtp(),
      log: (error) => failures.push(error),
    })),
  };
  return {
    /** What the task logged: a mail refused for good, or given up. */
    failures,
    run: () => runJobs(pool, tasks),
    /** Makes every mail waiting for its next try due now. */
    async due(): Promise<void> {
      await pool.query(
        `update graphile_worker._private_jobs set run_at = now()
          where task_id = (select id from graphile_worker._private_tasks
                            where identifier = $1)`,
        [TASKS.personMail],
      );
    },
    /** The mails still queued: each one's name, and its tries of how many. */
    async waiting(): Promise<
      Array<{ id: string; attempts: number; of: number }>
    > {
      const { rows } = await pool.query<{
        id: string;
        attempts: number;
        of: number;
      }>(
        `select payload->>'id' as id, attempts, max_attempts as of
           from graphile_worker._private_jobs
          where task_id = (select id from graphile_worker._private_tasks
                            where identifier = $1)
          order by id`,
        [TASKS.personMail],
      );
      return rows;
    },
    close: () => pool.end(),
  };
}

/**
 * `queuedMail` through the relay the environment or Administration names,
 * run by `relay.next` each time it looks for a mail.
 */
export function queuedMailOf(
  database: { url: string; db: Database },
  env: Parameters<typeof resolveSmtp>[1],
  relay: { sentBy: (run: () => Promise<void>) => void },
): ReturnType<typeof queuedMail> {
  const mails = queuedMail(
    database,
    async () => (await resolveSmtp(database.db, env)).config,
  );
  relay.sentBy(mails.run);
  return mails;
}
