#!/usr/bin/env node
// Reads one replicate's stream-json transcript and reports which agent-facing
// text it actually opened, which skills it invoked, and anything it touched
// outside its own checkout (a leak).
//
//   node harness/audit.mjs <run dir>   -> writes <run dir>/audit.json
import fs from "node:fs";
import path from "node:path";

const TEXT_PATTERNS = [
  [/(?:^|[\s/"'])AGENTS\.md\b/u, "AGENTS.md"],
  [/(?:^|[\s/"'])CLAUDE\.md\b/u, "CLAUDE.md"],
  [/(?:^|[\s/"'])REVIEW\.md\b/u, "REVIEW.md"],
  [/\.(?:agents|claude)\/skills\/(?<name>[\w-]+)/u, "skill"],
  [/docs\/(?<name>[\w-]+)\.md\b/u, "doc"],
  [/\.github\/pull_request_template\.md/u, "pull_request_template.md"],
];

const OUTSIDE = [
  /\/home\/user\/the-montessorians\b/u,
  /\/root\/\.claude\b/u,
  /~\/\.claude\b/u,
  /\/ablation\/runs\/(?!.*\/ws\b)/u,
];

const [dir] = process.argv.slice(2);
const ws = path.join(dir, "ws");

const lines = fs
  .readFileSync(path.join(dir, "transcript.jsonl"), "utf-8")
  .split("\n")
  .filter(Boolean);

const opened = new Map();
const skills = new Set();
const leaks = [];
const tools = {};
let result = null;
const note = (label, via) => opened.set(label, [...(opened.get(label) ?? []), via].slice(0, 5));

const scan = (text, via) => {
  for (const [regex, label] of TEXT_PATTERNS) {
    const m = regex.exec(text);

    if (m) {
      note(m.groups?.name ? `${label}:${m.groups.name}` : label, via);
    }
  }

  for (const regex of OUTSIDE) {
    if (regex.test(text) && !text.includes(ws)) {
      leaks.push(`${via}: ${text.slice(0, 200)}`);
    }
  }
};

for (const line of lines) {
  let event;

  try {
    event = JSON.parse(line);
  } catch {
    continue;
  }

  if (event.type === "result") {
    result = event;
  }

  if (event.type !== "assistant") {
    continue;
  }

  for (const block of event.message?.content ?? []) {
    if (block.type !== "tool_use") {
      continue;
    }

    tools[block.name] = (tools[block.name] ?? 0) + 1;
    const input = block.input ?? {};

    if (block.name === "Skill") {
      skills.add(input.skill ?? input.name ?? JSON.stringify(input));
      note(`skill:${input.skill ?? "?"}`, "Skill");
      continue;
    }

    if (block.name === "Read" || block.name === "Edit" || block.name === "Write") {
      scan(String(input.file_path ?? ""), block.name);
      continue;
    }

    if (block.name === "Bash") {
      scan(String(input.command ?? ""), "Bash");
      continue;
    }

    if (block.name === "Grep" || block.name === "Glob") {
      scan(`${input.path ?? ""} ${input.pattern ?? ""} ${input.glob ?? ""}`, block.name);
      continue;
    }

    scan(JSON.stringify(input), block.name);
  }
}

const audit = {
  costUsd: result?.total_cost_usd ?? null,
  durationMs: result?.duration_ms ?? null,
  finalMessage: result?.result ?? null,
  isError: result?.is_error ?? true,
  leaks,
  opened: Object.fromEntries([...opened].toSorted()),
  skillsInvoked: [...skills].toSorted(),
  tools,
  turns: result?.num_turns ?? null,
};

fs.writeFileSync(path.join(dir, "audit.json"), `${JSON.stringify(audit, null, 2)}\n`);

console.log(
  JSON.stringify({
    cost: audit.costUsd,
    leaks: leaks.length,
    opened: Object.keys(audit.opened),
    skills: audit.skillsInvoked,
    turns: audit.turns,
  })
);
