// A new organization's name is free text that lands outside the YAML block:
// in a YAML comment and in the issue's Markdown. A line break there let a
// submitter add profile keys (`pinned: true`) or an @mention (a lone "\r\r"
// is a blank line in CommonMark). Names must stay on one line.

import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";
import { load } from "js-yaml";

import { issueBody, namesNeedingSlugs, submissionSchema, submissionToYaml } from "./submission";
import type { YamlMap } from "./submission";

const LINE_BREAKS = ["\n", "\r", "\r\n", "\v", "\f", "\u0085", "\u2028", "\u2029"];

const orgName = fc
  .array(
    fc.oneof(
      fc.stringMatching(/^[A-Za-z]{1,8}$/u),
      fc.constantFrom(...LINE_BREAKS, " ", "@evil", "pinned: true", "`", "#")
    ),
    { maxLength: 8, minLength: 1 }
  )
  .map((parts) => `School ${parts.join("")}`);

const parse = (schools: string[]) =>
  submissionSchema.parse({
    kinds: ["alum"],
    name: "Jane Probe",
    schools: schools.map((name) => ({ name })),
    sources: [{ type: "article", url: "https://example.com/a" }],
    tagline: "Teacher",
    tags: ["education"],
  });

const LINE_BREAK_REGEX = /[\n\v\f\r\u0085\u2028\u2029]/u;

test("a new organization's name can't add lines to the YAML or the issue", () => {
  fc.assert(
    fc.property(fc.array(orgName, { maxLength: 3, minLength: 1 }), (names) => {
      const submission = parse(names);

      for (const school of submission.schools ?? []) {
        assert.doesNotMatch(school.name, LINE_BREAK_REGEX);
      }

      // SAFETY: submissionToYaml always dumps a mapping, so the document is a YamlMap.
      const doc = load(submissionToYaml(submission)) as YamlMap;
      assert.equal(doc.pinned, undefined);
      const body = issueBody(submission);

      const expected = names.map((name) => {
        const clean = name.replaceAll(/[\n\v\f\r\u0085\u2028\u2029]+/gu, " ").trim();

        const fence = "`".repeat(
          1 + Math.max(0, ...(clean.match(/`+/gu) ?? []).map((run) => run.length))
        );

        return `${fence} ${clean} ${fence}`;
      });

      assert.ok(body.includes(`\n\n**New organizations to add:** ${expected.join(", ")}\n\n`));
    })
  );
});

test("a link with an uppercase scheme is stored the way the schema accepts", () => {
  const submission = submissionSchema.parse({
    kinds: ["alum"],
    name: "Jane Probe",
    sources: [{ type: "article", url: "HTTPS://Example.com/A" }],
    tagline: "Teacher",
    tags: ["education"],
  });

  assert.equal(submission.sources?.[0]?.url, "https://Example.com/A");
});

test("names with letters slugify drops ask the maintainer for a slug", () => {
  const submission = submissionSchema.parse({
    kinds: ["alum"],
    name: "馬友友",
    schools: [{ name: "École 東京" }, { name: "Maple School" }],
    sources: [{ type: "article", url: "https://example.com/a" }],
    tagline: "Cellist",
    tags: ["education"],
  });

  assert.deepEqual(namesNeedingSlugs(submission), ["馬友友", "École 東京"]);
  assert.match(issueBody(submission), /\*\*Pick a slug:\*\*.*` 馬友友 `.*` École 東京 `/u);

  const latin = submissionSchema.parse({ ...submission, name: "José Núñez", schools: [] });
  assert.deepEqual(namesNeedingSlugs(latin), []);
  assert.doesNotMatch(issueBody(latin), /Pick a slug/u);
});
