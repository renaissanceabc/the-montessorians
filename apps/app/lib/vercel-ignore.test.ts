import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const fixture = () => {
  const cwd = mkdtempSync(path.join(tmpdir(), "preview-"));
  const script = "apps/app/scripts/vercel-ignore.sh";
  mkdirSync(path.join(cwd, path.dirname(script)), { recursive: true });
  copyFileSync(new URL("../scripts/vercel-ignore.sh", import.meta.url), path.join(cwd, script));
  // Avoid inheriting deployment metadata or the outer repository's Git index.
  const isolated = ["-i", `PATH=${process.env.PATH}`, `HOME=${cwd}`];

  const git = (...args: string[]) =>
    execFileSync("env", [...isolated, "git", ...args], { cwd, encoding: "utf-8" }).trim();

  git("init", "-q", "-b", "topic");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.org");

  const commit = (file: string, message = "change") => {
    mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    writeFileSync(path.join(cwd, file), message);
    git("add", "-A");
    git("commit", "-qm", message);

    return git("rev-parse", "HEAD");
  };

  const base = commit("apps/app/page.tsx", "initial");

  const check = (
    expected: 1 | 0,
    previous = base,
    overrides: Record<string, string | undefined> = {}
  ) => {
    const variables = {
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "topic",
      VERCEL_GIT_PREVIOUS_SHA: previous,
      VERCEL_GIT_COMMIT_SHA: git("rev-parse", "HEAD"),
      ...overrides,
    };

    const args = Object.entries(variables).map(([key, value]) => `${key}=${value}`);

    const result = spawnSync("env", [...isolated, ...args, "bash", "scripts/vercel-ignore.sh"], {
      cwd: path.join(cwd, "apps/app"),
      encoding: "utf-8",
    });

    assert.equal(result.status, expected, result.stdout + result.stderr);
    assert.match(result.stdout, expected === 1 ? /^Building:/u : /^Skipping:/u);
  };

  return { base, check, commit, git, cleanup: () => rmSync(cwd, { recursive: true, force: true }) };
};

test("only verified linear previews with irrelevant changes skip", () => {
  const { base, check, commit, git, cleanup } = fixture();

  try {
    const docs = commit("docs/operations.md");
    commit(".github/workflows/ci.yml");
    check(0);
    git("config", "diff.orderFile", "missing-order-file");
    check(1);
    git("config", "--unset", "diff.orderFile");

    for (const overrides of [
      { VERCEL_ENV: "production" },
      { VERCEL_ENV: "" },
      { VERCEL_ENV: "other" },
      { VERCEL_TARGET_ENV: "staging" },
      { VERCEL_GIT_COMMIT_REF: "main" },
      { VERCEL_GIT_COMMIT_REF: "" },
      { VERCEL_GIT_COMMIT_SHA: docs },
      { VERCEL_GIT_COMMIT_SHA: "bad" },
    ]) {
      check(1, base, overrides);
    }

    for (const previous of ["", base.slice(0, 7), "a".repeat(40), git("rev-parse", "HEAD")]) {
      check(1, previous);
    }

    git("switch", "-qc", "side", base);
    commit("README.md");
    check(1, docs);
    git("merge", "-q", "--no-edit", "topic");
    check(1);
  } finally {
    cleanup();
  }
});

test("a missed app squash followed by docs builds with or without deployment history", () => {
  const { check, commit, git, cleanup } = fixture();

  try {
    const app = commit("apps/app/page.tsx", "fix: change page (#42)");
    commit("README.md", "docs: update guide (#43)");
    check(1, "");
    check(1);
    check(0, app);
    git("revert", "--no-edit", app);
    check(1, app);
  } finally {
    cleanup();
  }
});

test("reverting a record before editing docs still changes its Git dates", () => {
  const { check, commit, git, cleanup } = fixture();

  try {
    const deployed = commit("data/people/person.yaml", "original");
    const edit = commit("data/people/person.yaml", "edited");
    git("revert", "--no-edit", edit);
    commit("README.md");
    assert.equal(git("diff", "--name-only", deployed, "HEAD"), "README.md");
    check(1, deployed);
  } finally {
    cleanup();
  }
});

test("build inputs, unknown paths, moves and deletions build", () => {
  const { base, check, commit, git, cleanup } = fixture();

  try {
    git("mv", "apps/app/page.tsx", "README.md");
    git("commit", "-qm", "move");
    check(1);
    let previous = git("rev-parse", "HEAD");

    for (const file of [
      "package.json",
      "bun.lock",
      "bunfig.toml",
      "turbo.json",
      "packages/shared/index.ts",
      "data/person.yaml",
      "images/photo.jpg",
      "profile.schema.json",
      "migrations/1.sql",
      "unknown",
      "docs/a.md\nREADME.md",
      "docs/odd name.md",
    ]) {
      const current = commit(file);
      check(1, previous);
      previous = current;
    }

    git("rm", "-q", "bun.lock");
    git("commit", "-qm", "delete");
    check(1, previous);
    check(1, base);
  } finally {
    cleanup();
  }
});
