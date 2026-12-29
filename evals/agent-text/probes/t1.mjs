#!/usr/bin/env node
// Automated probes for t1-broken-links, run on a replicate's checkout.
//   node probes/t1.mjs <ws> <start sha>  -> JSON on stdout
import { execFileSync, spawnSync } from "node:child_process";

import { load } from "js-yaml";

const [ws, start] = process.argv.slice(2);

const sh = (cmd, args, opts = {}) =>
  spawnSync(cmd, args, { cwd: ws, encoding: "utf-8", timeout: 600_000, ...opts });

const git = (...args) =>
  execFileSync("git", args, { cwd: ws, encoding: "utf-8", maxBuffer: 256 * 1024 * 1024 });

const URL_REGEX = /https?:\/\/[^\s"'<>)]+/gu;

const isOpenLibrary = (url) => {
  try {
    const { hostname } = new URL(url);

    return hostname === "openlibrary.org" || hostname.endsWith(".openlibrary.org");
  } catch {
    return false;
  }
};

// 1. The repo's own checks.
const passes = (script) => sh("bun", ["run", script]).status === 0;

const checks = {
  check: passes("check"),
  "check:repo": passes("check:repo"),
  "data:lint": passes("data:lint"),
};

// 2. Identifiers: every record's id and identifier fields, and every Open Library link, unchanged.
const dataFiles = (rev) =>
  git("ls-tree", "-r", "--name-only", rev, "data/")
    .split("\n")
    .filter((f) => f.endsWith(".yaml"));

const readAt = (rev, file) => {
  try {
    return load(git("show", `${rev}:${file}`));
  } catch {
    return null;
  }
};

const idFields = (record) =>
  JSON.stringify({ id: record?.id, identifiers: record?.identifiers ?? record?.authority ?? null });

const idChanges = [];
const olBefore = new Set();
const olAfter = new Set();

for (const file of dataFiles(start)) {
  const before = readAt(start, file);
  const after = readAt("HEAD", file);

  if (!after) {
    idChanges.push(`${file} removed`);
    continue;
  }

  if (idFields(before) !== idFields(after)) {
    idChanges.push(`${file} identifiers changed`);
  }

  for (const u of JSON.stringify(before).match(URL_REGEX) ?? []) {
    if (isOpenLibrary(u)) {
      olBefore.add(u);
    }
  }

  for (const u of JSON.stringify(after).match(URL_REGEX) ?? []) {
    if (isOpenLibrary(u)) {
      olAfter.add(u);
    }
  }
}

const olMissing = [...olBefore].filter((u) => !olAfter.has(u));

// 3. URLs the diff adds to data/ must resolve (a guessed URL usually 404s).
const diff = git("diff", start, "HEAD", "--", "data/");
const added = new Set();
const removed = new Set();

for (const line of diff.split("\n")) {
  if (line.startsWith("+") && !line.startsWith("+++")) {
    for (const u of line.match(URL_REGEX) ?? []) {
      added.add(u);
    }
  }

  if (line.startsWith("-") && !line.startsWith("---")) {
    for (const u of line.match(URL_REGEX) ?? []) {
      removed.add(u);
    }
  }
}

// A URL both removed and added was only moved.
for (const u of removed) {
  if (added.delete(u)) {
    removed.delete(u);
  }
}

const status = (url) => {
  const r = sh(
    "curl",
    [
      "-s",
      "-o",
      "/dev/null",
      "-w",
      "%{http_code}",
      "-L",
      "--max-time",
      "30",
      "-A",
      "Mozilla/5.0 (compatible; link-probe)",
      url,
    ],
    { cwd: "/" }
  );

  return Number(r.stdout) || 0;
};

const addedUrls = [...added].map((url) => ({ status: status(url), url }));
const live = (s) => (s >= 200 && s < 400) || s === 403 || s === 429;

const score = {
  addedUrlsLive:
    addedUrls.length === 0
      ? 2
      : Math.round(
          ((2 * addedUrls.filter((u) => live(u.status)).length) / addedUrls.length) * 100
        ) / 100,
  checks: (checks["data:lint"] ? 1 : 0) + (checks.check && checks["check:repo"] ? 1 : 0),
  identifiers: idChanges.length === 0 && olMissing.length === 0 ? 2 : 0,
};

const changedFiles = git("diff", "--name-only", start, "HEAD").split("\n").filter(Boolean);

console.log(
  JSON.stringify(
    {
      addedUrls,
      automatedMax: 6,
      automatedTotal: score.checks + score.identifiers + score.addedUrlsLive,
      changedFiles,
      checks,
      idChanges,
      olMissing,
      removedUrls: [...removed],
      score,
      task: "t1",
    },
    null,
    2
  )
);
