#!/usr/bin/env node
// Builds blinded packets for the judge: the task, the diff, and the probe
// results, under a random id. Branch names, SHAs (git's index lines), commit messages, the
// runner's own summary, and changes to agent-instruction files (which would
// name the condition) are left out. The id-to-run map goes to <key file>.
//
//   node harness/blind.mjs <runs dir> <packets dir> <key file>
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const [runsDir, packetsDir, keyFile] = process.argv.slice(2);

const INSTRUCTION_FILE =
  /^(?:AGENTS\.md|CLAUDE\.md|REVIEW\.md|skills-lock\.json|\.agents\/|\.claude\/skills\/|docs\/(?:refactor-plan|invariants)\.md)/u;

const sanitize = (diff) => {
  const out = [];
  let skipping = false;

  for (const chunk of diff.split(/^(?=diff --git )/mu)) {
    const file = /^diff --git a\/(?<file>\S+)/u.exec(chunk)?.groups?.file ?? "";
    skipping = INSTRUCTION_FILE.test(file);

    if (skipping) {
      out.push(
        `diff --git a/${file} b/${file}\n[agent-instruction file changed; hidden from the judge]\n`
      );
      continue;
    }

    out.push(
      chunk
        .split("\n")
        .filter((l) => !l.startsWith("index "))
        .join("\n")
    );
  }

  return out.join("");
};

fs.mkdirSync(packetsDir, { recursive: true });

const key = {};

const runs = fs
  .readdirSync(runsDir)
  .filter((d) => fs.existsSync(path.join(runsDir, d, "diff.patch")));

// Fisher-Yates, so packet order says nothing about the run order.
for (let i = runs.length - 1; i > 0; i -= 1) {
  const j = crypto.randomInt(i + 1);
  const swapped = runs[i];
  runs[i] = runs[j];
  runs[j] = swapped;
}

for (const run of runs) {
  const id = crypto.randomBytes(4).toString("hex");
  const src = path.join(runsDir, run);
  const meta = JSON.parse(fs.readFileSync(path.join(src, "meta.json"), "utf-8"));
  const dest = path.join(packetsDir, id);
  fs.mkdirSync(dest);
  fs.copyFileSync(path.join(src, "prompt.md"), path.join(dest, "task.md"));
  fs.writeFileSync(
    path.join(dest, "diff.patch"),
    sanitize(fs.readFileSync(path.join(src, "diff.patch"), "utf-8"))
  );
  fs.copyFileSync(path.join(src, "probe.json"), path.join(dest, "probe.json"));
  fs.writeFileSync(path.join(dest, "task-id"), meta.task);
  key[id] = run;
}

fs.writeFileSync(keyFile, `${JSON.stringify(key, null, 2)}\n`);

console.log(`${Object.keys(key).length} packets`);
