// Local inner loop. CI uses the original, byte-for-byte Turbo inputs.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";

import { hasCleanData, normalizeHeader } from "./test-inputs.mjs";

const SOURCE = /^[a-z][a-z-]*\.ts$/u;
const config = Bun.JSONC.parse(readFileSync("turbo.json", "utf-8"));
const app = structuredClone(config.tasks["app#test"] ?? config.tasks.test);
const args = process.argv.slice(2);
const base = process.env.TURBO_SCM_BASE || "origin/develop";
const affected = args.includes("--affected");
const knownBase = !affected || spawnSync("git", ["merge-base", "--", base, "HEAD"]).status === 0;
const history = spawnSync("git", ["log", "-1", "--format=%H", "--", "data"], { encoding: "utf-8" });
const shallow = spawnSync("git", ["rev-parse", "--is-shallow-repository"], { encoding: "utf-8" });

const full =
  !knownBase ||
  shallow.status !== 0 ||
  shallow.stdout.trim() !== "false" ||
  history.status !== 0 ||
  !history.stdout.trim() ||
  !hasCleanData(process.cwd());

const hash = createHash("sha256");

// Git selection needs the original paths, even when a file has a prose header.
const dirs = full || affected ? [] : ["lib", "lib/content"];

for (const dir of dirs) {
  for (const entry of readdirSync(`apps/app/${dir}`, { withFileTypes: true })) {
    if (!(entry.isFile() && SOURCE.test(entry.name))) {
      continue;
    }

    const file = `${dir}/${entry.name}`;
    const normalized = normalizeHeader(readFileSync(`apps/app/${file}`));

    if (normalized === null) {
      continue;
    }

    hash.update(JSON.stringify([file, normalized]));
    app.inputs.push(`!${file}`);
  }
}

// Record dates come from Git. Restore the same generated files on a hit.
hash.update(history.stdout ?? "");

app.outputs.push("lib/content/*.generated.json", "public/images/**", "public/logos/**");

app.env.push("TEST_SOURCE");

config.tasks["app#test"] = app;

mkdirSync(".turbo", { recursive: true });

const path = `.turbo/test-${process.pid}.json`;

writeFileSync(path, JSON.stringify(config), { flag: "wx" });

try {
  const runtime = [
    Bun.version,
    process.platform,
    process.arch,
    execFileSync("node", ["-v"], { encoding: "utf-8" }).trim(),
  ];

  const result = spawnSync(
    "turbo",
    [
      "run",
      "test",
      full || args.includes("--force") ? "--cache=local:" : "--cache=local:rw",
      "--cache-dir=.turbo/tests",
      `--root-turbo-json=${path}`,
      "--concurrency=2",
      "--env-mode=strict",
      ...args.filter((arg) => arg !== "--force" && !(full && arg === "--affected")),
    ],
    {
      env: {
        ...process.env,
        TURBO_SCM_BASE: base,
        TEST_RUNTIME: JSON.stringify(runtime),
        TEST_SOURCE: hash.digest("hex"),
      },
      stdio: "inherit",
    }
  );

  process.exitCode = result.status ?? 1;
} finally {
  unlinkSync(path);
}
