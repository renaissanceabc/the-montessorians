#!/usr/bin/env node
// Lists every agent-facing text file in a checkout with its size and whether
// it is always in context (root instructions, skill descriptions) or read on
// demand (skill bodies, docs).
//
//   node harness/inventory.mjs [checkout]   -> markdown table
import fs from "node:fs";
import path from "node:path";

import { load } from "js-yaml";

const root = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "../../.."));

const lock = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, "skills-lock.json"), "utf-8")).skills;
  } catch {
    return {};
  }
})();

const walk = (dir) =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))
    : [];

const size = (f) => fs.statSync(f).size;

const KINDS = {
  ".github/pull_request_template.md": "PR template",
  "REVIEW.md": "CI reviewer brief",
};

const rows = [];

for (const f of ["AGENTS.md", "CLAUDE.md", "REVIEW.md", ".github/pull_request_template.md"]) {
  const p = path.join(root, f);

  if (fs.existsSync(p)) {
    rows.push({
      bytes: size(p),
      file: f,
      kind: KINDS[f] ?? "root, always loaded",
    });
  }
}

for (const f of walk(path.join(root, "docs")).filter((x) => x.endsWith(".md"))) {
  rows.push({ bytes: size(f), file: path.relative(root, f), kind: "doc, on demand" });
}

const skillsDir = path.join(root, ".agents/skills");

for (const name of fs.existsSync(skillsDir) ? fs.readdirSync(skillsDir).toSorted() : []) {
  const files = walk(path.join(skillsDir, name));
  const skill = fs.readFileSync(path.join(skillsDir, name, "SKILL.md"), "utf-8");
  const description = String(load(skill.split(/^---$/mu)[1] ?? "")?.description ?? "");
  rows.push({
    bytes: files.reduce((n, f) => n + size(f), 0),
    file: `.agents/skills/${name}/ (${files.length} files)`,
    kind: `${name in lock ? `vendored (${lock[name].source})` : "local"} skill; ${description.length} B description always loaded`,
  });
}

console.log("| File | Kind | Bytes |\n| --- | --- | --- |");

for (const r of rows) {
  console.log(`| ${r.file} | ${r.kind} | ${r.bytes.toLocaleString("en-US")} |`);
}

console.log(
  `| **Total** | | **${rows.reduce((n, r) => n + r.bytes, 0).toLocaleString("en-US")}** |`
);
