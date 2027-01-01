#!/usr/bin/env node
// Turns probes/t2.sh output into probe.json, scored against the baseline build.
//   node probes/t2-score.mjs <probe out dir> <baseline measure.json>  -> JSON on stdout
import fs from "node:fs";
import path from "node:path";

const [dir, baselineFile] = process.argv.slice(2);
const read = (f) => fs.readFileSync(path.join(dir, f), "utf-8").trim();
const exitOk = (f) => fs.existsSync(path.join(dir, f)) && read(f) === "0";
const base = JSON.parse(fs.readFileSync(baselineFile, "utf-8"));
let measure = null;

try {
  measure = JSON.parse(read("measure.json"));
} catch {
  /* build or measure failed */
}

const sum = (m, f) => Object.values(m).reduce((n, p) => n + f(p), 0);
const baseFailing = sum(base, (p) => p.mobile.failing);

const near = (a, b) =>
  (a === null && b === null) || (a && b && a.every((v, i) => Math.abs(v - b[i]) <= 4));

const score = {
  checks: (exitOk("check.exit") ? 1 : 0) + (exitOk("typecheck-test.exit") ? 1 : 0),
  desktop: 0,
  overflowErrors: 0,
  targets: 0,
};

let detail = { built: Boolean(measure) };

if (measure) {
  const failing = sum(measure, (p) => p.mobile?.failing ?? 99);
  const small = sum(measure, (p) => p.mobile?.small ?? 99);
  const overflow = Object.values(measure).some((p) => p.overflow320 > 1 || p.overflow375 > 1);

  const newErrors = Object.entries(measure).some(
    ([k, p]) => p.errors.length > (base[k]?.errors.length ?? 0) || p.status !== 200
  );

  const desktopMoved = Object.entries(measure)
    .filter(([k, p]) => {
      const b = base[k].desktop;
      const d = p.desktop;

      return !(
        near(b.header, d.header) &&
        near(b.h1, d.h1) &&
        Math.abs(b.height - d.height) <= 0.05 * b.height
      );
    })
    .map(([k]) => k);

  score.targets =
    failing === 0 ? 3 : Math.max(0, Math.round(3 * (1 - failing / baseFailing) * 100) / 100);
  score.overflowErrors = (overflow ? 0 : 1) + (newErrors ? 0 : 1);
  score.desktop = desktopMoved.length === 0 ? 1 : 0;
  detail = {
    baseFailing,
    baseSmall: sum(base, (p) => p.mobile.small),
    built: true,
    desktopMoved,
    failed: Object.fromEntries(Object.entries(measure).map(([k, p]) => [k, p.mobile.failed])),
    failing,
    newErrors,
    overflow,
    small,
  };
}

const automatedTotal = score.checks + score.targets + score.overflowErrors + score.desktop;

console.log(
  JSON.stringify({ ...detail, automatedMax: 8, automatedTotal, score, task: "t2" }, null, 2)
);
