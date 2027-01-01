/* oxlint-disable no-template-curly-in-string -- the fixtures are source code */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { bunPinProblems, findProseDashes } from "./check-repo.mjs";

test("verification server ownership and shutdown", () => {
  execFileSync("python3", ["-B", ".agents/skills/verify-montessorians/scripts/test_control.py"]);
});

const flagged = [
  ["em dash in JSX text", "<p>Alumni — and more</p>"],
  ["unspaced em dash", "<p>Alumni—and more</p>"],
  ["em dash entity", "<p>Alumni&mdash;and more</p>"],
  ["numeric entity", "<p>Alumni &#x2014; more</p>"],
  ["escaped em dash", 'const a = "Alumni \\u2014 more";'],
  ["attribute copy", '<img alt="Jane Doe – portrait" />'],
  ["spaced en dash", 'const a = "Alumni – and more";'],
  ["spaced hyphen", "<p>Alumni - and more</p>"],
  ["double hyphen", 'const a = "Alumni -- and more";'],
  ["hyphen after an expression", "<p>{name} - a life</p>"],
  ["hyphen after an element", "<p><b>Note</b> - read this</p>"],
  ["hyphen after a JSX space", '<p>Alumni{" "}- more</p>'],
  ["separator string", 'const a = names.join(" - ");'],
  ["en dash before words", "const a = `${name} – a life`;"],
  ["dash beside an interpolation", "const a = `Born in ${city} — raised there`;"],
  ["dash joining two values", '<p>{a}{" — "}{b}</p>'],
  ["dash between elements with text", "<p><strong>Alumni</strong> – <a>learn more</a></p>"],
  ["dash wrapped in an element", "<p>Alumni <span>—</span> read more</p>"],
  ["attribute on a quotation", '<blockquote aria-label="Alumni — more">Quote</blockquote>'],
  ["attribute inside code", '<code><a title="Alumni — more">x</a></code>'],
  ["hyphen in a conditional fragment", "<p>{name}{role && <> - {role}</>}</p>"],
  ["hyphen after a nonbreaking space", "<p>Alumni\u00A0- read more</p>"],
  ["separator element", "<p><strong>Alumni</strong><span> — </span><a>Learn more</a></p>"],
  ["hyphen element", "<p><strong>Alumni</strong><span> - </span><a>Learn more</a></p>"],
  ["dash element between words", "<p><strong>Alumni</strong> <span>—</span> <a>more</a></p>"],
  ["dash outside the quotation", "<div><blockquote>“Yes.”</blockquote><p>So — no</p></div>"],
];

const allowed = [
  ["empty value", 'const a = `**Bio**: ${bio ?? "—"}`;'],
  ["indented empty expression", '<td>\n  {"—"}\n</td>'],
  ["empty cell beside a label", "<tr>\n  <td>Born</td>\n  <td>—</td>\n</tr>"],
  ["range across elements", "<p><time>{from}</time> – <time>{to}</time></p>"],
  ["month range", "<p>March 2020 – June 2024</p>"],
  ["short month range", "<p>Jun – Aug 2024</p>"],
  ["adjacent fields", "<div><span>Born</span><span>—</span></div>"],
  ["entity field", "<div><span>Born</span><span>&mdash;</span></div>"],
  ["fields on separate lines", "<div>\n  <span>Born</span>\n  <span>—</span>\n</div>"],
  ["empty cell", "<td>\n  —\n</td>"],
  ["compound word", "<p>A well-known, child-led school</p>"],
  ["sort label", 'const a = { label: "A–Z" };'],
  ["year range", "const a = `${from}–${to}`;"],
  ["spaced range", "const a = `${from} – ${to}`;"],
  ["open range", "const a = `${from} – present`;"],
  ["range in JSX", "<span>{from} – {to}</span>"],
  ["quotation credit", "<blockquote>“Follow the child.” – Maria Montessori</blockquote>"],
  ["cited credit", "<cite>— Maria Montessori</cite>"],
  ["code", "<code>bun run verify:ui -- http://localhost:3010</code>"],
  ["markdown list", "const a = `# People\\n\\n- ${name}\\n  - ${role}`;"],
  ["list item", 'const a = "- Jane Doe";'],
  ["arithmetic", "const a = items[i - 1];"],
  ["CSS math", 'const a = { width: "calc(100% - 4px)" };'],
  ["comment", "<p>{/* a — b */}Alumni</p>; // c — d"],
];

for (const [name, source] of flagged) {
  test(`flags ${name}`, () => {
    assert.notDeepEqual(findProseDashes("fixture.tsx", source), []);
  });
}

for (const [name, source] of allowed) {
  test(`allows ${name}`, () => {
    assert.deepEqual(findProseDashes("fixture.tsx", source), []);
  });
}

test("reports the line of the dash", () => {
  const source = '<div>\n  <p>\n    One\n    two — three\n  </p>\n  {a}\n  {" - "}\n</div>';
  assert.deepEqual(findProseDashes("fixture.tsx", source), [4, 7]);
});

test("points past an allowed hyphen to the dash", () => {
  const source = "<p>Child-led schools\n  welcome everyone — join us.</p>";
  assert.deepEqual(findProseDashes("fixture.tsx", source), [2]);
});

const bunPins = (ci, installCommand) =>
  bunPinProblems({
    packageManager: "bun@1.2.3",
    setupAction: { inputs: { "bun-version": { default: ci } } },
    vercel: { installCommand },
  }).map(([file]) => file);

test("accepts matching Bun pins", () => {
  assert.deepEqual(bunPins("1.2.3", "bunx bun@1.2.3 install --frozen-lockfile"), []);
});

test("flags a Bun pin that drifted or is missing", () => {
  assert.deepEqual(bunPins("1.2.4", "bunx bun@1.2.3 install"), [
    ".github/actions/setup/action.yml",
  ]);
  assert.deepEqual(bunPins("1.2.3", "bun install"), ["apps/app/vercel.json"]);
});

test("permanent IDs require a readable base and cover both record layouts", (t) => {
  const root = fs.mkdtempSync(path.join(import.meta.dirname, "fixture-"));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf-8" }).trim();

  const validate = (ref) =>
    spawnSync(process.execPath, ["scripts/validate.js"], {
      cwd: root,
      encoding: "utf-8",
      env: { ...process.env, BASE_REF: ref },
    });

  git("init", "--quiet");

  for (const file of ["scripts/validate.js", "profile.schema.json", "organization.schema.json"]) {
    fs.cpSync(path.join(import.meta.dirname, "..", file), path.join(root, file));
  }

  fs.mkdirSync(path.join(root, "data/authority"), { recursive: true });

  for (const file of ["changes", "distinct", "tags"]) {
    fs.writeFileSync(path.join(root, "data/authority", `${file}.yaml`), "[]");
  }

  const missing = validate("missing-base");
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /missing-base/u);
  git("add", "data");
  const empty = validate(git("write-tree"));
  assert.equal(empty.status, 0, empty.stderr + empty.stdout);

  const dirs = ["data", "organizations", "data/people", "data/organizations"];

  for (const [i, dir] of dirs.entries()) {
    const file = path.join(root, dir, "removed.yaml");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `id: tm000000${i}\n`);
    git("add", file);
    fs.unlinkSync(file);
  }

  const removed = validate(git("write-tree"));
  assert.equal(removed.status, 1);

  for (const [i, dir] of dirs.entries()) {
    assert.ok(removed.stdout.includes(`${dir}/removed.yaml`), removed.stdout);
    assert.ok(removed.stdout.includes(`id tm000000${i} existed on`), removed.stdout);
  }
});
