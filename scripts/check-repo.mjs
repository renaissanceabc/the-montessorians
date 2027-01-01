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
import * as ast from "typescript/ast";
import { API } from "typescript/sync";

const ROOT = path.resolve(import.meta.dirname, "..");

const parser = new API({ cwd: ROOT });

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

// DESIGN.md "Copy". JSX is read as it renders, so a dash is judged next to its neighbours.
// VALUE stands for an interpolation, OMITTED for text that isn't prose, BREAK for a block edge.
const VALUE = "\uFFFC";
const OMITTED = "\uFFFD";
const BREAK = "\0";

// Quotations and code are not the site's prose.
const NOT_PROSE_TAGS = new Set(["blockquote", "cite", "code", "pre", "q"]);

const BLOCK_TAGS = new Set(
  (
    "address article aside blockquote br dd div dl dt figcaption figure footer form " +
    "h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section table tbody td tfoot th " +
    "thead tr ul"
  ).split(" ")
);

// What can stand at either end of a range: a number, an interpolation or a month.
const MONTH =
  "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|" +
  "Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\b\\.?";

const RANGE_END = `[\\uFFFC\\d]|${MONTH}`;

const RANGE_DASH_REGEX = new RegExp(
  `(?<=(?:${RANGE_END})\\s*)–(?=\\s*(?:${RANGE_END}|present\\b))`,
  "gu"
);

const EM_OR_SPACED_EN_DASH_REGEX = /[—―]|(?<=\s)–|–(?=\s)/u;

// Needs text (or the single space of a separator like " - ") before it on the same line,
// which leaves markdown list markers alone.
const SPACED_HYPHEN_REGEX = /(?<=^[ \t]|[^\s][ \t]+)-{1,2}(?=\s|$)/u;
const CSS_MATH_REGEX = /\b(?:calc|clamp|max|min)\(/u;
const DASH_REGEX = /[—―–-]/gu;
const WRITTEN_DASH_REGEX = /[—―–-]|&(?:[mn]dash|#821[12]|#x201[34]);|\\u201[345]/giu;

// A string that is only a dash marks an empty value.
const EMPTY_VALUE_REGEX = /^[—–-]$/u;

const ENTITIES = [
  [/&(?:mdash|#8212|#x2014);/giu, "—"],
  [/&(?:ndash|#8211|#x2013);/giu, "–"],
  [/&(?:nbsp|#160|#xa0);|[\u00A0\u2009\u202F]/giu, " "],
];

const decodeDashEntities = (text) => {
  let result = text;

  for (const [entity, character] of ENTITIES) {
    result = result.replace(entity, character);
  }

  return result;
};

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

/** Where the first prose dash sits in a line of rendered text, or -1. */
const proseDashIndex = (line, isJsx) => {
  // Markup pads a lone placeholder with spaces; a " - " string is a separator.
  if (EMPTY_VALUE_REGEX.test(isJsx ? line.trim() : line)) {
    return -1;
  }

  const text = line.replaceAll(RANGE_DASH_REGEX, "~");
  const dash = EM_OR_SPACED_EN_DASH_REGEX.exec(text);

  if (dash) {
    return dash.index;
  }

  return CSS_MATH_REGEX.test(text) ? -1 : (SPACED_HYPHEN_REGEX.exec(text)?.index ?? -1);
};

/** JSX text as React renders it: indentation and line breaks between tags disappear. */
const renderedJsxText = (raw) => {
  const lines = raw.split(/\r?\n/u);

  return lines
    .map((line, index) => {
      const start = index === 0 ? line : line.trimStart();

      return index === lines.length - 1 ? start : start.trimEnd();
    })
    .filter(Boolean)
    .join(" ");
};

// A part is a piece of rendered text and, if it was written out, the node it came from.
const part = (text, node) => ({ node, text: decodeDashEntities(text) });

// Text that isn't prose can still carry prose attributes, such as aria-label.
const queueAttributes = (node, queue) => {
  if (ast.isJsxAttributes(node)) {
    queue.push(node);

    return;
  }

  node.forEachChild((child) => queueAttributes(child, queue));
};

const isStringLiteralLike = (node) =>
  ast.isStringLiteral(node) || ast.isNoSubstitutionTemplateLiteral(node);

const isElement = (node) => ast.isJsxElement(node) || ast.isJsxSelfClosingElement(node);

const writtenText = (node) => {
  if (ast.isJsxText(node)) {
    return renderedJsxText(node.text);
  }

  const { expression } = node;

  return expression && isStringLiteralLike(expression) ? expression.text : null;
};

// An element holding only an unpadded dash, such as <span>—</span>.
const isDashField = (node) =>
  ast.isJsxElement(node) &&
  node.children.length === 1 &&
  (ast.isJsxText(node.children[0]) || ast.isJsxExpression(node.children[0])) &&
  EMPTY_VALUE_REGEX.test(decodeDashEntities(writtenText(node.children[0]) ?? ""));

// Among elements with nothing rendered between them, not even a space, a dash field stands
// alone, as in a grid. `null` marks the break on either side of it.
const splitFields = (children) => {
  const onlyElements = children.every(
    (child) => isElement(child) || (ast.isJsxText(child) && renderedJsxText(child.text) === "")
  );

  return onlyElements
    ? children.flatMap((child) => (isDashField(child) ? [null, child, null] : [child]))
    : [...children];
};

/** Line numbers in a TypeScript source where site prose uses a dash. */
export const findProseDashes = (file, source) => {
  const tree = parser.createSourceFile(file, source).sourceFile;
  const lines = new Set();

  const report = (written, index) => {
    const { node, text } = written;
    const start = ast.isJsxText(node) ? node.pos : node.getStart(tree);
    const nth = text.slice(0, index).match(DASH_REGEX)?.length ?? 0;
    const match = [...source.slice(start, node.end).matchAll(WRITTEN_DASH_REGEX)][nth];
    lines.add(tree.getLineAndCharacterOfPosition(start + (match?.index ?? 0)).line + 1);
  };

  // Checks each block of text, then points at the part holding the dash.
  const check = (parts, isJsx) => {
    let offset = 0;
    const joined = parts.map((item) => item.text).join("");

    for (const block of joined.split(BREAK)) {
      const found = proseDashIndex(block, isJsx);

      if (found !== -1) {
        const index = offset + found;
        let end = 0;

        for (const item of parts) {
          const begin = end;
          end += item.text.length;

          if (index < end) {
            if (item.node) {
              report(item, index - begin);
            }

            break;
          }
        }
      }

      offset += block.length + 1;
    }
  };

  // Fills `parts` with a JSX tree's text and `queue` with the code inside it.
  const render = (node, parts, queue) => {
    if (node === null) {
      parts.push({ text: BREAK });
    } else if (ast.isJsxText(node)) {
      parts.push(part(renderedJsxText(node.text), node));
    } else if (ast.isJsxExpression(node)) {
      // `{/* comment */}` renders nothing.
      if (!node.expression) {
        return;
      }

      if (isStringLiteralLike(node.expression)) {
        parts.push(part(node.expression.text, node.expression));
      } else {
        parts.push({ text: VALUE });
        queue.push(node.expression);
      }
    } else if (ast.isJsxFragment(node)) {
      for (const child of splitFields(node.children)) {
        render(child, parts, queue);
      }
    } else {
      const opening = ast.isJsxElement(node) ? node.openingElement : node;
      const tag = opening.tagName.getText(tree);
      const edge = BLOCK_TAGS.has(tag) ? [{ text: BREAK }] : [];
      parts.push(...edge);

      if (NOT_PROSE_TAGS.has(tag)) {
        parts.push({ text: OMITTED });
        queueAttributes(node, queue);
      } else {
        queue.push(opening.attributes);

        if (ast.isJsxElement(node)) {
          for (const child of splitFields(node.children)) {
            render(child, parts, queue);
          }
        } else if (edge.length === 0) {
          parts.push({ text: VALUE });
        }
      }

      parts.push(...edge);
    }
  };

  const visit = (node) => {
    if (ast.isJsxElement(node) || ast.isJsxSelfClosingElement(node) || ast.isJsxFragment(node)) {
      const parts = [];
      const queue = [];
      render(node, parts, queue);
      check(parts, true);

      for (const nested of queue) {
        visit(nested);
      }

      return;
    }

    if (ast.isTemplateExpression(node)) {
      const parts = [part(node.head.text, node.head)];

      for (const span of node.templateSpans) {
        parts.push({ text: VALUE }, part(span.literal.text, span.literal));
        visit(span.expression);
      }

      check(parts, false);

      return;
    }

    if (isStringLiteralLike(node)) {
      check([part(node.text, node)], false);

      return;
    }

    node.forEachChild(visit);
  };

  visit(tree);

  return [...lines].toSorted((a, b) => a - b);
};

const checkSiteCopy = () => {
  const files = trackedFiles().filter(
    (file) =>
      /^(?:apps|packages)\/.+\.tsx?$/u.test(file) &&
      !/\.(?:test\.tsx?|d\.ts)$/u.test(file) &&
      exists(file)
  );

  for (const file of files) {
    for (const line of findProseDashes(file, read(file))) {
      fail(`${file}:${line}`, "dash in site prose; split the sentence or use a comma (DESIGN.md)");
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

/** The Bun each installer uses, against package.json's packageManager. */
export const bunPinProblems = ({ packageManager, setupAction, vercel }) => {
  const pin = packageManager.replace(/^bun@/u, "");
  const ci = setupAction?.inputs?.["bun-version"]?.default;
  const deploy = /\bbun@(?<version>\S+)/u.exec(vercel?.installCommand ?? "")?.groups?.version;

  return [
    [".github/actions/setup/action.yml", ci],
    // Vercel's own Bun is older and leaves stale links when it updates a cached node_modules.
    ["apps/app/vercel.json", deploy],
  ].flatMap(([file, version]) =>
    version === pin ? [] : [[file, `installs with bun ${version ?? "(unpinned)"}, not ${pin}`]]
  );
};

const checkBunPins = () => {
  const problemsFound = bunPinProblems({
    packageManager: JSON.parse(read("package.json")).packageManager,
    setupAction: load(read(".github/actions/setup/action.yml")),
    vercel: JSON.parse(read("apps/app/vercel.json")),
  });

  for (const [file, message] of problemsFound) {
    fail(file, message);
  }
};

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  checkWorkflows();
  checkActionPins();
  checkSkills();
  checkNoPersonalEmails();
  checkSiteCopy();
  checkEnvSchema();
  checkPackageManager();
  checkBunPins();

  if (problems.length > 0) {
    console.error(problems.join("\n"));
    console.error(`\n${problems.length} repo rule${problems.length === 1 ? "" : "s"} broken`);
    process.exit(1);
  }

  console.log("Repo rules pass");
}
