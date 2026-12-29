#!/usr/bin/env node

/**
 * Checks a pull request body against .github/pull_request_template.md:
 * every section is filled in, and Risk names each guarded path the diff touches.
 *
 *   PR_BODY="$(cat body.md)" node scripts/check-pr-body.mjs changed-files.txt
 */

import fs from "node:fs";

const SECTIONS = ["What changed", "Why", "How checked", "Visual evidence", "Risk", "How to revert"];

// Paths a reviewer has to know about before merging, and words in Risk that count as naming them.
export const GUARDED = [
  {
    label: "`.github/`",
    test: (f) => f.startsWith(".github/"),
    words: [".github", "workflow", "ci"],
  },
  {
    label: "`vercel.json`",
    test: (f) => f.endsWith("vercel.json"),
    words: ["vercel.json", "vercel"],
  },
  {
    label: "release config",
    test: (f) => f === "release-please-config.json" || f === ".release-please-manifest.json",
    words: ["release"],
  },
  {
    label: "env files",
    test: (f) => f.endsWith(".env.schema") || /(?:^|\/)\.env(?:\.|$)/u.test(f),
    words: ["env"],
  },
  {
    label: "permanent ids",
    test: (f) => f === "data/authority/changes.yaml",
    words: ["id", "ids", "permanent"],
  },
];

const COMMENT_REGEX = /<!--[\s\S]*?-->/gu;
const HEADING_REGEX = /^##\s+(?<title>.+?)\s*$/gmu;
const WORD_REGEX = /[\w./-]+/gu;

/** Section bodies keyed by heading, with HTML comments removed. */
export const sections = (body) => {
  // Strip until nothing changes, so a comment hidden inside another can't survive.
  let text = body;

  for (let previous = ""; previous !== text;) {
    previous = text;
    text = text.replaceAll(COMMENT_REGEX, "");
  }

  const found = new Map();
  const headings = [...text.matchAll(HEADING_REGEX)];

  for (const [i, match] of headings.entries()) {
    const start = match.index + match[0].length;
    const end = headings[i + 1]?.index ?? text.length;
    found.set(match.groups.title, text.slice(start, end).trim());
  }

  return found;
};

export const checkBody = (body, changedFiles) => {
  const problems = [];
  const found = sections(body ?? "");

  for (const title of SECTIONS) {
    if (!found.has(title)) {
      problems.push(`missing the "## ${title}" section from the template`);
    } else if (found.get(title) === "") {
      problems.push(`"## ${title}" is empty (write N/A if it doesn't apply)`);
    }
  }

  const riskText = (found.get("Risk") ?? "").toLowerCase();
  const risk = new Set(riskText.match(WORD_REGEX));

  for (const guard of GUARDED) {
    const touched = changedFiles.filter(guard.test);
    const named = guard.words.some((w) => risk.has(w) || (w.includes(".") && riskText.includes(w)));

    if (touched.length > 0 && !named) {
      problems.push(
        `the diff touches ${guard.label} (${touched.join(", ")}) but Risk doesn't say so`
      );
    }
  }

  return problems;
};

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const [listFile = "/dev/null"] = process.argv.slice(2);
  const changed = fs.readFileSync(listFile, "utf-8").split("\n").filter(Boolean);
  const problems = checkBody(process.env.PR_BODY, changed);

  if (problems.length > 0) {
    console.error(problems.map((p) => `PR body: ${p}`).join("\n"));
    process.exit(1);
  }

  console.log("PR body follows the template");
}
