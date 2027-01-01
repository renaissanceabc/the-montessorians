import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { hasCleanData, normalizeHeader } from "./test-inputs.mjs";

test("a new profile can depend on mtime both before and after staging", (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), "test-inputs-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  execFileSync("git", ["init", "--quiet"], { cwd, env: { PATH: process.env.PATH } });
  assert.equal(hasCleanData(cwd), true);
  mkdirSync(path.join(cwd, "data", "people"), { recursive: true });
  writeFileSync(path.join(cwd, "data", "people", "fixture.yaml"), "");
  assert.equal(hasCleanData(cwd), false);
  execFileSync("git", ["add", "data"], { cwd, env: { PATH: process.env.PATH } });
  assert.equal(hasCleanData(cwd), false);
});

const normalize = (text) => normalizeHeader(Buffer.from(text));

test("leading prose can change without hiding code, directives or line shifts", () => {
  const original = normalize("// Types (build-time)\nexport const value = 1;");
  assert.equal(original, "\nexport const value = 1;");
  assert.equal(normalize("// Types from tRPC/DB\nexport const value = 1;"), original);
  assert.notEqual(normalize("// Types (build-time)\nexport const value = 2;"), original);
  assert.notEqual(normalize("// Types\n// More\nexport const value = 1;"), original);

  for (const text of ["// @ts-ignore", "// eslint-disable", "// doctest", "/// reference"]) {
    assert.equal(normalize(`${text}\nexport const value = 1;`), null);
  }
});
