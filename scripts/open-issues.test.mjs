/**
 * The check that no issue is open on SonarCloud. It passes on an analysis
 * of the very commit that counts none, and on nothing else: not on an
 * older analysis, a count that is missing, or a service that is silent.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  issueLine,
  judge,
  openCount,
  pageOf,
  projectOf,
  subjectOf,
} from "./open-issues.mjs";

const PROJECT = projectOf(process.env);
const SHA = "a".repeat(40);
const OLDER = "b".repeat(40);
const CLEAN = { bugs: 0, vulnerabilities: 0, codeSmells: 0 };
const PULL = { sha: SHA, pull: "12" };
const MAIN = { sha: SHA, pull: undefined };

/** SonarCloud, its answers given in turn per endpoint, the last repeated. */
function sonar(answers) {
  const asked = [];
  const compared = [];
  const given = new Map();
  let clock = 0;
  return {
    asked,
    compared,
    tools: {
      fetcher: async (url) => {
        const { hostname, pathname, searchParams } = new URL(url);
        // GitHub is asked one thing, whether a commit holds another.
        const path =
          hostname === "api.github.com"
            ? "compare"
            : pathname.replace("/api/", "");
        asked.push(`${path}?${searchParams}`);
        if (path === "compare") compared.push(pathname.split("/").at(-1));
        const turns = answers[path];
        assert.ok(turns, `nothing answers ${path}`);
        const turn = given.get(path) ?? 0;
        given.set(path, turn + 1);
        const body = turns[Math.min(turn, turns.length - 1)];
        if (body instanceof Error) throw body;
        if (typeof body === "number") return { ok: false, status: body };
        return { ok: true, status: 200, json: async () => body };
      },
      pause: async (ms) => {
        clock += ms;
      },
      now: () => clock,
    },
    waited: () => clock,
  };
}

const pulls = (sha, status = CLEAN, key = "12") => ({
  pullRequests: [{ key, status, commit: { sha } }],
});
const branches = (sha, status = CLEAN) => ({
  branches: [{ name: "main", isMain: true, status, commit: { sha } }],
});
const issue = {
  component: `${PROJECT}:scripts/a.sh`,
  line: 3,
  rule: "shell:S7688",
  message: "Use '[['\n::error::instead",
};

describe("the project asked about", () => {
  it("is named after the repository the check runs in", () => {
    assert.equal(
      projectOf({ GITHUB_REPOSITORY: "tableurdb/tableurdb" }),
      "tableurdb_tableurdb",
    );
    assert.equal(projectOf({ GITHUB_REPOSITORY: "a-b/c.d" }), "a-b_c.d");
    assert.equal(projectOf({}), "tableurdb_tableurdb");
  });

  it("is refused when that is no repository", () => {
    for (const GITHUB_REPOSITORY of ["tableurdb", "a/b/c", "a/b&x=1"]) {
      assert.throws(() => projectOf({ GITHUB_REPOSITORY }), /not a repository/);
    }
  });
});

describe("no issue open on SonarCloud", () => {
  it("passes a pull request whose commit was analysed and adds none", async () => {
    const { tools, asked } = sonar({
      "project_pull_requests/list": [pulls(SHA)],
    });
    const { passed } = await judge(PULL, tools);
    assert.equal(passed, true);
    assert.deepEqual(asked, [`project_pull_requests/list?project=${PROJECT}`]);
  });

  it("refuses one minor issue, and says where it is", async () => {
    const { tools, asked } = sonar({
      "project_pull_requests/list": [pulls(SHA, { ...CLEAN, codeSmells: 1 })],
      "issues/search": [{ issues: [issue] }],
    });
    const { passed, lines } = await judge(PULL, tools);
    assert.equal(passed, false);
    assert.ok(
      lines.includes("- scripts/a.sh:3 shell:S7688: Use '[[' ::error::instead"),
    );
    assert.match(asked.at(-1), /pullRequest=12&resolved=false/);
  });

  it("refuses on the count alone when the list is not ready", async () => {
    const { tools } = sonar({
      "project_pull_requests/list": [pulls(SHA, { ...CLEAN, bugs: 2 })],
      "issues/search": [{ issues: [] }],
    });
    const { passed, lines } = await judge(PULL, tools);
    assert.equal(passed, false);
    assert.match(lines[0], /pull request 12: 2\./);
  });

  it("waits for this commit's analysis, past an older one and a failure", async () => {
    const { tools, waited } = sonar({
      "project_pull_requests/list": [
        { pullRequests: [] },
        pulls(OLDER),
        503,
        new Error("no route"),
        pulls(SHA),
      ],
    });
    assert.equal((await judge(PULL, tools)).passed, true);
    assert.equal(waited(), 60_000);
  });

  it("does not take another pull request's analysis for its own", async () => {
    const { tools } = sonar({
      "project_pull_requests/list": [pulls(SHA, CLEAN, "13")],
    });
    await assert.rejects(judge(PULL, tools), /has not analysed/);
  });

  it("gives up after ten minutes, and does not pass", async () => {
    const never = sonar({ "project_pull_requests/list": [pulls(OLDER)] });
    await assert.rejects(judge(PULL, never.tools), /has not analysed a+\./);
    assert.equal(never.waited(), 600_000);
    const down = sonar({ "project_pull_requests/list": [500] });
    await assert.rejects(judge(PULL, down.tools), /answered 500/);
  });

  it("judges the whole project on main", async () => {
    const clean = sonar({ "project_branches/list": [branches(SHA)] });
    assert.equal((await judge(MAIN, clean.tools)).passed, true);
    const held = sonar({
      "project_branches/list": [branches(SHA, { ...CLEAN, codeSmells: 1 })],
      "issues/search": [{ issues: [issue] }],
    });
    assert.equal((await judge(MAIN, held.tools)).passed, false);
    assert.doesNotMatch(held.asked.at(-1), /pullRequest/);
  });

  it("judges a commit of main that a later one followed", async () => {
    const followed = sonar({
      "project_branches/list": [branches(OLDER)],
      "project_analyses/search": [
        { analyses: [{ revision: OLDER }] },
        { analyses: [{ revision: OLDER }, { revision: SHA }] },
      ],
    });
    assert.equal((await judge(MAIN, followed.tools)).passed, true);
    assert.equal(followed.waited(), 15_000);
  });

  it("judges a commit of main passed over by the analysis of one that holds it", async () => {
    const overtaken = sonar({
      "project_branches/list": [branches(OLDER, { ...CLEAN, bugs: 1 })],
      "project_analyses/search": [{ analyses: [{ revision: OLDER }] }],
      compare: [{ status: "ahead", behind_by: 0, ahead_by: 2 }],
      "issues/search": [{ issues: [issue] }],
    });
    // The later analysis read this commit too: its issue is this one's.
    assert.equal((await judge(MAIN, overtaken.tools)).passed, false);
    assert.deepEqual(overtaken.compared, [`${SHA}...${OLDER}`]);
    const clean = sonar({
      "project_branches/list": [branches(OLDER)],
      "project_analyses/search": [{ analyses: [{ revision: OLDER }] }],
      compare: [{ status: "ahead", behind_by: 0, ahead_by: 1 }],
    });
    assert.equal((await judge(MAIN, clean.tools)).passed, true);
    assert.equal(clean.waited(), 0);
  });

  it("does not take the analysis of a commit that came before", async () => {
    // The last analysis is of an earlier commit: this one's is still to come.
    for (const answer of [
      { status: "behind", behind_by: 1, ahead_by: 0 },
      { status: "diverged", behind_by: 1, ahead_by: 3 },
      { status: "identical", behind_by: 0, ahead_by: 0 },
    ]) {
      const earlier = sonar({
        "project_branches/list": [branches(OLDER)],
        "project_analyses/search": [{ analyses: [{ revision: OLDER }] }],
        compare: [answer],
      });
      await assert.rejects(
        judge(MAIN, earlier.tools),
        /has not analysed a+\./,
        answer.status,
      );
      assert.equal(earlier.waited(), 600_000);
    }
    const silent = sonar({
      "project_branches/list": [branches(OLDER)],
      "project_analyses/search": [{ analyses: [{ revision: OLDER }] }],
      compare: [403],
    });
    await assert.rejects(judge(MAIN, silent.tools), /GitHub answered 403/);
  });

  it("asks GitHub nothing for a pull request", async () => {
    const never = sonar({ "project_pull_requests/list": [pulls(OLDER)] });
    await assert.rejects(judge(PULL, never.tools), /has not analysed/);
    assert.deepEqual(never.compared, []);
  });

  it("takes a count that is missing for no zero", () => {
    assert.equal(openCount({ bugs: 1, vulnerabilities: 2, codeSmells: 3 }), 6);
    for (const status of [
      undefined,
      {},
      { bugs: 0, vulnerabilities: 0 },
      { ...CLEAN, codeSmells: "0" },
    ]) {
      assert.throws(() => openCount(status), /gave no count/);
    }
  });

  it("refuses a run that does not say what it judges", () => {
    assert.deepEqual(
      subjectOf({
        EVENT_NAME: "pull_request",
        PULL_NUMBER: "12",
        HEAD_SHA: SHA,
      }),
      PULL,
    );
    assert.deepEqual(subjectOf({ EVENT_NAME: "push", HEAD_SHA: SHA }), MAIN);
    for (const env of [
      {},
      { EVENT_NAME: "push", HEAD_SHA: "main" },
      { EVENT_NAME: "pull_request", HEAD_SHA: SHA },
      { EVENT_NAME: "pull_request", HEAD_SHA: SHA, PULL_NUMBER: "1&x=2" },
    ]) {
      assert.throws(() => subjectOf(env), /is not a/);
    }
  });

  it("links the open issues alone, not those already corrected", () => {
    assert.equal(
      pageOf(PULL),
      `https://sonarcloud.io/project/issues?id=${PROJECT}&pullRequest=12&issueStatuses=OPEN%2CCONFIRMED`,
    );
    assert.equal(
      issueLine({ rule: "r", message: "m", component: "p:f" }),
      "- f r: m",
    );
  });

  it("is a job ci-ok asks for", async () => {
    const ci = await readFile(
      fileURLToPath(new URL("../.github/workflows/ci.yml", import.meta.url)),
      "utf8",
    );
    assert.ok(ci.includes("run: node scripts/open-issues.mjs"));
    assert.match(ci, /needs:\s+\[[^\]]*\bissues\b[^\]]*\]/);
  });
});
