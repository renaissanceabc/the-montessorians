import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

import { branches, classify, snapshot, worktrees } from "./branch-inventory.mjs";

const tip = "a".repeat(40);
const merge = "b".repeat(40);
const base = "c".repeat(40);
const repo = { full_name: "renaissanceabc/the-montessorians", default_branch: "develop" };

const refs = new Map([
  ["feature", { tip, guarded: false }],
  ["develop", { tip: base, guarded: true }],
]);

const date = "2025-01-01T00:00:00Z";

const pr = {
  number: 1,
  state: "closed",
  closed_at: date,
  merged_at: date,
  merge_commit_sha: merge,
  head: { ref: "feature", sha: tip, repo },
  base: { ref: "develop", repo },
};

const report = (pulls, contains = () => true) =>
  classify("feature", refs, pulls, "develop", contains);

test("only exact heads with a verified merge on the live base count as merged", () => {
  const calls = [];

  const row = report([pr], (a, b) => {
    calls.push([a, b]);

    return true;
  });

  assert.deepEqual(calls, [
    [merge, base],
    [tip, merge],
  ]);
  assert.equal(row.state, "merged");
  assert.ok(row.holds.includes("Activity and ownership unverified"));
  assert.equal(report([pr], () => false).state, "unknown");
  assert.match(report([pr], (a) => a === merge).holds.join(","), /squash/u);
  assert.equal(report([{ ...pr, merge_commit_sha: null }]).state, "unknown");
  assert.equal(report([{ ...pr, merged_at: null }]).state, "closed-unmerged");
  assert.equal(report([{ ...pr, state: "open", merged_at: null, closed_at: null }]).state, "open");
  assert.equal(report([]).state, "absent");
});

test("distinguish reuse, forks, ambiguous and incomplete records", () => {
  const moved = { ...pr, head: { ...pr.head, sha: `${tip.slice(0, 39)}b` } };
  assert.equal(report([moved]).state, "moved/reused");
  assert.equal(report([moved, pr]).state, "moved/reused");
  assert.equal(report([pr, pr]).state, "unknown");
  assert.equal(report([{ ...pr, head: { ...pr.head, sha: tip.slice(0, 8) } }]).state, "unknown");

  for (const source of [null, { full_name: "other/repo" }]) {
    const row = report([{ ...pr, head: { ...pr.head, repo: source } }]);
    assert.equal(row.state, "unknown");
    assert.match(row.holds.join(","), /Fork/u);
  }
});

test("shared branches and both sides of a stack are held", () => {
  const shared = classify("develop", refs, [{ ...pr, state: "open" }], "develop");

  for (const reason of ["Default branch", "Shared branch", "Protected", "Open PR targets branch"]) {
    assert.ok(shared.holds.includes(reason));
  }

  const stacked = report([{ ...pr, base: { ref: "other", repo } }]);
  assert.match(stacked.holds.join(","), /stacked/u);
  assert.equal(stacked.state, "unknown");
});

test("reject stale snapshots, missing pages and incomplete source data", () => {
  assert.throws(() => snapshot(repo, refs, [], new Map([...refs, ["feature", { tip: base }]])));
  assert.throws(() => snapshot(repo, refs, [pr, pr], refs));
  assert.throws(() => snapshot(repo, refs, [{ ...pr, head: null }], refs));
});

test("hold locked, dirty, detached and unreadable trees without disclosing paths", () => {
  const raw = `worktree /hidden\npath\0HEAD ${tip}\0branch refs/heads/feature\0locked hidden\0\0worktree /hidden2\0HEAD ${base}\0detached\0\0`;

  for (const change of [" M", "??", "!!"]) {
    const trees = worktrees(raw, (...args) => {
      assert.ok(args.includes("--ignored"));
      assert.ok(args.includes("--untracked-files=normal"));

      return args[1] === "/hidden2" ? null : `${change} hidden\0`;
    });

    assert.doesNotMatch(JSON.stringify(trees), /hidden/u);
    assert.match(trees[0].holds.join(","), /Locked.*changes/u);
    assert.match(trees[1].holds.join(","), /Detached.*unavailable/u);
  }

  assert.equal(worktrees(null), null);
});

test("a stale upstream does not imply unpushed commits when the live tip matches", () => {
  const raw = `feature\t${tip}\trefs/remotes/origin/feature\torigin\trefs/heads/feature\n`;

  const [row] = branches(raw, [], [report([pr])], (cmd, flag) => {
    if (flag === "--is-shallow-repository") {
      return "false\n";
    }

    return cmd === "rev-parse" ? base : "2\t3\n";
  });

  assert.deepEqual([row.ahead, row.behind], [2, 3]);
  assert.equal(row.tip, report([pr]).tip);
  assert.match(row.holds.join(","), /Stale.*Ahead of locally recorded upstream/u);
  assert.doesNotMatch(row.holds.join(","), /unpushed/iu);
  const [missing] = branches(raw, null, null, () => null);
  assert.equal(missing.ahead, null);
  assert.match(missing.holds.join(","), /unavailable.*Missing upstream/u);
});

test("reject all arguments before running inventory commands", () => {
  const result = spawnSync(process.execPath, ["scripts/branch-inventory.mjs", "--apply"], {
    encoding: "utf-8",
  });

  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /without arguments/u);
});

test("shallow and unverified history cannot establish unpushed commits", () => {
  for (const shallow of ["true\n", null]) {
    const [row] = branches(`feature\t${tip}\trefs/remotes/origin/feature`, [], [], (cmd, flag) => {
      assert.equal(cmd, "rev-parse");

      return flag === "--is-shallow-repository" ? shallow : base;
    });

    assert.deepEqual([row.ahead, row.behind], [null, null]);
    assert.ok(row.holds.includes("Shallow or unverified history"));
    assert.doesNotMatch(row.holds.join(","), /Ahead of|unpushed/iu);
  }
});

test("a second checkout can add lock and change warnings", () => {
  const raw = `worktree /first\0HEAD ${tip}\0branch refs/heads/feature\0\0worktree /second\0HEAD ${tip}\0branch refs/heads/feature\0locked\0\0`;
  const trees = worktrees(raw, (_, path) => (path === "/first" ? "" : "!! ignored\0"));
  const [row] = branches(`feature\t${tip}\t\t\t`, trees, [], () => "false");
  assert.match(row.holds.join(","), /Locked.*changes/u);
  assert.equal(row.holds.length, new Set(row.holds).size);
});

test("commits ahead of a verified upstream stay on hold", () => {
  const raw = `feature\t${base}\trefs/remotes/origin/feature\torigin\trefs/heads/feature\n`;

  const [row] = branches(raw, [], [report([pr])], (cmd, flag) => {
    if (flag === "--is-shallow-repository") {
      return "false\n";
    }

    return cmd === "rev-parse" ? tip : "1\t0\n";
  });

  assert.deepEqual([row.ahead, row.behind], [1, 0]);
  assert.ok(row.holds.includes("Ahead of locally recorded upstream"));
  assert.ok(row.holds.includes("No matching live remote tip"));
  assert.ok(!row.holds.includes("Stale or unverified upstream"));
});
