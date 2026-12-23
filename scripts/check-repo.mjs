#!/usr/bin/env node

/**
 * Repo rules that used to live only as prose in AGENTS.md and the skills.
 * Each check prints what broke and where; the script exits 1 if any did.
 *
 *   node scripts/check-repo.mjs
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { load } from "js-yaml";

const ROOT = path.resolve(import.meta.dirname, "..");

// The ruleset requires these job names (plus Vercel, which is the Vercel app's status).
// Renaming one leaves every PR waiting on a check that never reports.
const REQUIRED_CHECKS = ["Check", "Format Data", "Validate", "PR Title"];

// Skills written for this repo. Everything else in .agents/skills is vendored by
// `bunx skills add` and must be listed in skills-lock.json.
const LOCAL_SKILLS = new Set([
  "git-flow",
  "open-pr",
  "tune-up",
  "verify-before-pr",
  "verify-montessorians",
]);

const ACRONYMS = new Map([
  ["api", "API"],
  ["ci", "CI"],
  ["pr", "PR"],
  ["ui", "UI"],
]);

const KEBAB_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const SHA_PIN_REGEX = /^[^@\s]+@[0-9a-f]{40}$/u;
const VERSION_COMMENT_REGEX = /#\s*v\d+(?:\.\d+){0,2}\b/u;
const USES_LINE_REGEX = /^\s*-?\s*uses:\s*(?<ref>\S+)(?<rest>.*)$/u;
const EMAIL_REGEX = /[\w.%+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/giu;
const ALLOWED_EMAIL_REGEX =
  /(?:noreply|no-reply)@|@(?:example\.(?:com|org|net)|users\.noreply\.github\.com)$/iu;
const SCHEMA_ITEM_REGEX = /^(?<name>[A-Z][A-Z0-9_]*)=(?<value>.*)$/u;
// A schema item may point at another variable or call a Varlock function, never hold a literal.
const SCHEMA_REFERENCE_REGEX = /^(?:\$[A-Z_][A-Z0-9_]*|[a-z][A-Za-z]*\(.*\))$/u;

const problems = [];
const fail = (where, message) => problems.push(`${where}: ${message}`);

const read = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf-8");
const exists = (relative) => fs.existsSync(path.join(ROOT, relative));
const trackedFiles = () =>
  execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf-8" })
    .split("\0")
    .filter(Boolean);

export const titleCase = (id) =>
  id
    .split("-")
    .map((word) => ACRONYMS.get(word) ?? word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

/** Sentence case: first word capitalized, later words lowercase unless an acronym. */
export const isSentenceCase = (name) => {
  const [first, ...rest] = name.split(" ");
  const acronyms = new Set(ACRONYMS.values());
  const firstOk = acronyms.has(first) || /^[A-Z][a-z0-9]*$/u.test(first ?? "");
  return firstOk && rest.every((word) => acronyms.has(word) || /^[a-z0-9]+$/u.test(word));
};

const checkWorkflows = () => {
  const dir = ".github/workflows";
  const jobNames = new Set();
  for (const file of fs.readdirSync(path.join(ROOT, dir)).toSorted()) {
    const where = `${dir}/${file}`;
    if (!file.endsWith(".yml")) {
      fail(where, "workflows use the .yml extension");
      continue;
    }
    if (!KEBAB_REGEX.test(file.slice(0, -4))) {
      fail(where, "workflow file names are kebab-case");
    }
    const workflow = load(read(where));
    const name = String(workflow?.name ?? "");
    if (!isSentenceCase(name)) {
      fail(
        where,
        `workflow name ${JSON.stringify(workflow?.name)} should be a short noun in sentence case`
      );
    }
    for (const [id, job] of Object.entries(workflow?.jobs ?? {})) {
      if (!KEBAB_REGEX.test(id)) {
        fail(where, `job id "${id}" should be kebab-case`);
      }
      if (job?.name !== titleCase(id)) {
        fail(
          where,
          `job "${id}" should be named "${titleCase(id)}", not ${JSON.stringify(job?.name)}`
        );
      }
      jobNames.add(job?.name);
    }
  }
  for (const name of REQUIRED_CHECKS) {
    if (!jobNames.has(name)) {
      fail(
        dir,
        `no job is named "${name}", a required check; change the ruleset in the same step as a rename`
      );
    }
  }
};

const checkActionPins = () => {
  const files = trackedFiles().filter((f) => f.startsWith(".github/") && /\.ya?ml$/u.test(f));
  for (const file of files) {
    for (const [index, line] of read(file).split("\n").entries()) {
      const match = USES_LINE_REGEX.exec(line);
      const ref = match?.groups?.ref;
      if (!ref || ref.startsWith("./") || ref.startsWith("docker://")) {
        continue;
      }
      if (!SHA_PIN_REGEX.test(ref)) {
        fail(`${file}:${index + 1}`, `pin ${ref} to a full commit SHA`);
      } else if (!VERSION_COMMENT_REGEX.test(match.groups.rest)) {
        fail(`${file}:${index + 1}`, `add the version as a comment after the SHA, e.g. "# v1.2.3"`);
      }
    }
  }
};

const checkSkills = () => {
  const lock = JSON.parse(read("skills-lock.json")).skills ?? {};
  const agentsDir = ".agents/skills";
  const claudeDir = ".claude/skills";
  const installed = exists(agentsDir) ? fs.readdirSync(path.join(ROOT, agentsDir)).toSorted() : [];
  for (const name of installed) {
    if (!(LOCAL_SKILLS.has(name) || name in lock)) {
      fail(
        `${agentsDir}/${name}`,
        "vendored skills are added with `bunx skills add` and recorded in skills-lock.json"
      );
    }
    const link = path.join(ROOT, claudeDir, name);
    const target =
      fs.existsSync(link) && fs.lstatSync(link).isSymbolicLink() ? fs.readlinkSync(link) : null;
    if (target !== `../../${agentsDir}/${name}`) {
      fail(`${claudeDir}/${name}`, `should be a symlink to ../../${agentsDir}/${name}`);
    }
  }
  for (const name of Object.keys(lock)) {
    if (!installed.includes(name)) {
      fail("skills-lock.json", `lists ${name}, which is not in ${agentsDir}`);
    }
  }
  if (exists(claudeDir)) {
    for (const name of fs.readdirSync(path.join(ROOT, claudeDir))) {
      if (!installed.includes(name)) {
        fail(`${claudeDir}/${name}`, `has no skill in ${agentsDir}`);
      }
    }
  }
};

// Data records and generated changelogs may name contacts; code, config, and docs may not.
const skipEmailScan = (file) =>
  file.startsWith("data/") ||
  file.startsWith(".agents/") ||
  file.endsWith("CHANGELOG.md") ||
  file === "bun.lock";

const checkNoPersonalEmails = () => {
  for (const file of trackedFiles()) {
    if (
      skipEmailScan(file) ||
      !exists(file) ||
      fs.lstatSync(path.join(ROOT, file)).isSymbolicLink()
    ) {
      continue;
    }
    const text = read(file);
    if (text.includes("\0")) {
      continue;
    }
    for (const address of text.match(EMAIL_REGEX) ?? []) {
      if (!ALLOWED_EMAIL_REGEX.test(address)) {
        fail(file, `personal email address ${address}; use a noreply or example address`);
      }
    }
  }
};

const checkEnvSchema = () => {
  const file = "apps/app/.env.schema";
  for (const [index, line] of read(file).split("\n").entries()) {
    const value = SCHEMA_ITEM_REGEX.exec(line)?.groups?.value.trim();
    // Only these two fixed public OTLP settings may be literals.
    if (
      line === "OTEL_EXPORTER_OTLP_ENDPOINT=https://api.axiom.co" ||
      line === "OTEL_SERVICE_NAME=montessorians-app"
    ) {
      continue;
    }
    if (value && !SCHEMA_REFERENCE_REGEX.test(value)) {
      fail(`${file}:${index + 1}`, "the schema holds names and rules only, never a value");
    }
  }
};

const checkPackageManager = () => {
  for (const lockfile of [
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "npm-shrinkwrap.json",
  ]) {
    if (trackedFiles().some((f) => path.basename(f) === lockfile)) {
      fail(lockfile, "this repo uses bun; delete it and run `bun install`");
    }
  }
};

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  checkWorkflows();
  checkActionPins();
  checkSkills();
  checkNoPersonalEmails();
  checkEnvSchema();
  checkPackageManager();
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    console.error(`\n${problems.length} repo rule${problems.length === 1 ? "" : "s"} broken`);
    process.exit(1);
  }
  console.log("Repo rules pass");
}
