#!/usr/bin/env node
/**
 * Fails while SonarCloud holds an open issue: on a pull request, one of
 * those it adds; on main, any of the project's. SonarCloud's own check
 * judges ratings, and a few minor issues leave a rating at its best.
 *
 *   EVENT_NAME=pull_request PULL_NUMBER=12 HEAD_SHA=<sha> node scripts/open-issues.mjs
 *   EVENT_NAME=push HEAD_SHA=<sha> node scripts/open-issues.mjs
 *
 * SonarCloud analyses each push on its own, beside this job: the analysis
 * of this very commit is waited for, ten minutes at most, and a commit it
 * did not analyse does not pass. Its answers are public: no token.
 */
import { pathToFileURL } from "node:url";

const SITE = "https://sonarcloud.io";
/** SonarCloud names a project after its repository, `owner_name`. */
export function projectOf(env) {
  const repository = env.GITHUB_REPOSITORY || "tableurdb/tableurdb";
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) {
    throw new Error("GITHUB_REPOSITORY is not a repository.");
  }
  return repository.replace("/", "_");
}

const PROJECT = projectOf(process.env);
const KINDS = ["bugs", "vulnerabilities", "codeSmells"];
const WAIT_MS = 10 * 60 * 1000;
const PAUSE_MS = 15 * 1000;
const ANSWER_MS = 20 * 1000;

/** What this run judges, from its environment, or the refusal. */
export function subjectOf(env) {
  const sha = env.HEAD_SHA ?? "";
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("HEAD_SHA is not a commit.");
  if (env.EVENT_NAME !== "pull_request") return { sha, pull: undefined };
  const pull = env.PULL_NUMBER ?? "";
  if (!/^[1-9][0-9]{0,9}$/.test(pull)) {
    throw new Error("PULL_NUMBER is not a number.");
  }
  return { sha, pull };
}

/** The open issues a status counts. A count that is missing is no zero. */
export function openCount(status) {
  return KINDS.reduce((sum, kind) => {
    const count = status?.[kind];
    if (!Number.isInteger(count) || count < 0) {
      throw new Error(`SonarCloud gave no count of ${kind}.`);
    }
    return sum + count;
  }, 0);
}

/** One issue on one line, whatever its message holds. */
export function issueLine(issue) {
  const file = String(issue.component ?? "").replace(/^[^:]*:/, "");
  const place = issue.line ? `${file}:${issue.line}` : file;
  return `- ${place} ${issue.rule}: ${issue.message}`.replace(/\s+/g, " ");
}

/** Where a person reads the same issues. */
export function pageOf(subject) {
  const query = new URLSearchParams({ id: PROJECT });
  if (subject.pull) query.set("pullRequest", subject.pull);
  query.set("issueStatuses", "OPEN,CONFIRMED");
  return `${SITE}/project/issues?${query}`;
}

async function ask(fetcher, path, query) {
  const url = `${SITE}/api/${path}?${new URLSearchParams(query)}`;
  const answer = await fetcher(url, { signal: AbortSignal.timeout(ANSWER_MS) });
  if (!answer.ok) {
    throw new Error(`SonarCloud answered ${answer.status} to ${path}.`);
  }
  return answer.json();
}

/**
 * The status SonarCloud gives the subject once it has analysed its commit,
 * or undefined until then. Two merges close together: main's status may be
 * of the later one by the time the first is judged.
 */
async function analysed(fetcher, { sha, pull }) {
  if (pull) {
    const { pullRequests } = await ask(fetcher, "project_pull_requests/list", {
      project: PROJECT,
    });
    const found = pullRequests.find(({ key }) => key === pull);
    return found?.commit?.sha === sha ? found.status : undefined;
  }
  const { branches } = await ask(fetcher, "project_branches/list", {
    project: PROJECT,
  });
  const main = branches.find(({ isMain }) => isMain);
  if (main?.commit?.sha === sha) return main.status;
  const { analyses } = await ask(fetcher, "project_analyses/search", {
    project: PROJECT,
    ps: "100",
  });
  return analyses.some(({ revision }) => revision === sha)
    ? main?.status
    : undefined;
}

/** Waits for the commit's analysis. An answer that fails is asked again. */
async function statusOf(subject, { fetcher, pause, now }) {
  const until = now() + WAIT_MS;
  let last = `SonarCloud has not analysed ${subject.sha}.`;
  for (;;) {
    try {
      const status = await analysed(fetcher, subject);
      if (status) return status;
      last = `SonarCloud has not analysed ${subject.sha}.`;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    if (now() >= until) throw new Error(last);
    await pause(PAUSE_MS);
  }
}

/**
 * The lines to print and whether the commit passes. The counts decide:
 * they are written with the analysis, and the list of issues a moment
 * after it.
 */
export async function judge(subject, tools) {
  const open = openCount(await statusOf(subject, tools));
  const whose = subject.pull ? `pull request ${subject.pull}` : "main";
  if (open === 0) {
    return { passed: true, lines: [`No open issue on ${whose}.`] };
  }
  const { issues } = await ask(tools.fetcher, "issues/search", {
    componentKeys: PROJECT,
    ...(subject.pull ? { pullRequest: subject.pull } : {}),
    resolved: "false",
    ps: "100",
  });
  return {
    passed: false,
    lines: [
      `Open issues on ${whose}: ${open}. Correct each; one shown false is marked so on SonarCloud, with its reason.`,
      ...issues.map(issueLine),
      pageOf(subject),
    ],
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const { passed, lines } = await judge(subjectOf(process.env), {
      fetcher: fetch,
      pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: Date.now,
    });
    console.log(lines.join("\n"));
    if (!passed) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
