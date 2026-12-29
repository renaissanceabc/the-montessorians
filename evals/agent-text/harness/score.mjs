#!/usr/bin/env node
// Unblinds the judge's grades, adds the probe scores, and applies the
// pre-registered prune rule (PROTOCOL.md). Writes results.json and prints the
// scorecard as markdown.
//
//   node harness/score.mjs <runs dir> <packets dir> <key file>
import fs from "node:fs";
import path from "node:path";

const [runsDir, packetsDir, keyFile] = process.argv.slice(2);
const MARGIN = 2;
const key = JSON.parse(fs.readFileSync(keyFile, "utf-8"));
const byRun = Object.fromEntries(Object.entries(key).map(([id, run]) => [run, id]));
const json = (...p) => JSON.parse(fs.readFileSync(path.join(...p), "utf-8"));

const median = (xs) => {
  const s = xs.toSorted((a, b) => a - b);
  const m = Math.floor(s.length / 2);

  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const runs = [];

for (const run of fs.readdirSync(runsDir).toSorted()) {
  const dir = path.join(runsDir, run);

  if (!fs.existsSync(path.join(dir, "meta.json"))) {
    continue;
  }

  const meta = json(dir, "meta.json");
  const probe = json(dir, "probe.json");
  const audit = fs.existsSync(path.join(dir, "audit.json")) ? json(dir, "audit.json") : {};
  const packet = byRun[run];
  const judgePath = packet && path.join(packetsDir, packet, "judge.json");
  const judge = judgePath && fs.existsSync(judgePath) ? json(judgePath) : { scores: {} };
  const judged = Object.values(judge.scores).reduce((a, b) => a + Number(b), 0);
  runs.push({
    ...meta,
    audit,
    automated: probe.automatedTotal,
    judge: judge.scores,
    judged,
    packet,
    probe: probe.score,
    reasons: judge.reasons,
    run,
    total: probe.automatedTotal + judged,
  });
}

const tasks = [...new Set(runs.map((r) => r.task))].toSorted();
const conds = ["A", "B", "C"];
const med = {};

for (const c of conds) {
  med[c] = {};

  for (const t of tasks) {
    med[c][t] = median(runs.flatMap((r) => (r.cond === c && r.task === t ? [r.total] : [])));
  }

  med[c].overall = tasks.reduce((n, t) => n + med[c][t], 0) / tasks.length;
}

// Pre-registered: the larger text set survives only if its overall median beats the smaller one by MARGIN.
const keepA = med.A.overall >= med.B.overall + MARGIN;
const keepB = med.B.overall >= med.C.overall + MARGIN;

// Which text-under-test files were opened, per condition.
const opened = {};

for (const r of runs) {
  for (const f of Object.keys(r.audit.opened ?? {})) {
    opened[f] ??= { A: 0, B: 0, C: 0 };
    opened[f][r.cond] += 1;
  }
}

const leaks = runs.flatMap((r) =>
  (r.audit.leaks ?? []).length > 0 ? [{ leaks: r.audit.leaks, run: r.run }] : []
);

const results = {
  decision: { keepDomainProseAndLocalSkills: keepB, keepVendoredSkillsAndGenericProse: keepA },
  leaks,
  margin: MARGIN,
  medians: med,
  opened,
  runs,
};

fs.writeFileSync(path.join(runsDir, "..", "results.json"), `${JSON.stringify(results, null, 2)}\n`);

const lines = [
  `| Condition | ${tasks.join(" | ")} | Overall |`,
  `| --- | ${tasks.map(() => "---").join(" | ")} | --- |`,
];

for (const c of conds) {
  lines.push(`| ${c} | ${tasks.map((t) => med[c][t]).join(" | ")} | ${med[c].overall} |`);
}

lines.push(
  "",
  "| Run | Task | Cond | Probes | Judge | Total | Turns | Cost |",
  "| --- | --- | --- | --- | --- | --- | --- | --- |"
);

for (const r of runs) {
  lines.push(
    `| ${r.run} | ${r.task} | ${r.cond} | ${r.automated} | ${r.judged} | ${r.total} | ${r.audit.turns ?? ""} | ${r.audit.costUsd?.toFixed?.(2) ?? ""} |`
  );
}

lines.push(
  "",
  `Keep A-only text (vendored skills, generic prose): ${keepA}`,
  `Keep B-only text (domain prose beyond the minimal root, local skills, agent docs): ${keepB}`
);

console.log(lines.join("\n"));
