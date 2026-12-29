// Regression properties for "stop pre-filling the contribute form from YAML
// placeholders" (24bd123a). Switching an incomplete form to YAML used to fill
// in "Full Name", "A short tagline" and "Tag", which then flowed back into the
// form. The YAML now keeps blank keys, and YAML round-trips to the same form.

import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";
import { load } from "js-yaml";

import { CONTRIBUTOR_ROLES, LINK_TYPES, SOURCE_TYPES } from "@/lib/content/types";

import { slugify, submissionSchema, submissionToYaml, yamlToSubmission } from "./submission";
import type { Submission, YamlMap } from "./submission";

const word = fc.stringMatching(/^[A-Za-z][a-z]{1,9}$/u);

const words = (max: number) =>
  fc.array(word, { maxLength: max, minLength: 1 }).map((w) => w.join(" "));

// Free text that YAML has to quote: colons, hashes, quotes, leading dashes, accents.
const tricky = fc
  .array(
    fc.oneof(word, fc.constantFrom(":", "#", "'", '"', "- ", "José", "&", "*", "?", "!", "%")),
    {
      maxLength: 6,
      minLength: 1,
    }
  )
  .map((parts) => parts.join(" ").trim())
  .filter((t) => t.length >= 3 && !t.endsWith("."));

const httpsUrl = fc.webUrl({ validSchemes: ["https"] });

const source = fc.oneof(
  fc.record({
    note: fc.option(tricky, { nil: undefined }),
    type: fc.constantFrom(...SOURCE_TYPES.filter((t) => t !== "personal-knowledge")),
    url: httpsUrl,
  }),
  fc.record({ note: tricky, type: fc.constant("personal-knowledge" as const) })
);

const submission = fc
  .record({
    kinds: fc.constantFrom<Submission["kinds"]>(["alum"], ["contributor"], ["alum", "contributor"]),
    links: fc.option(
      fc.array(fc.record({ type: fc.constantFrom(...LINK_TYPES), url: httpsUrl }), {
        maxLength: 2,
        minLength: 1,
      }),
      { nil: undefined }
    ),
    name: words(3).filter((n) => n.length >= 2),
    quotes: fc.option(fc.array(tricky, { maxLength: 2, minLength: 1 }), { nil: undefined }),
    roles: fc.array(fc.constantFrom(...CONTRIBUTOR_ROLES), { maxLength: 2, minLength: 1 }),
    sources: fc.array(source, { maxLength: 2, minLength: 1 }),
    tagline: tricky.filter((t) => t.length <= 100),
    tags: fc.array(words(2), { maxLength: 4, minLength: 1 }),
  })
  .map((s) => submissionSchema.parse(s));

/** The list with `undefined` keys dropped, since an unset key and an `undefined` one read the same. */
const defined = <T extends object>(list: T[] | undefined) =>
  list?.map((item) => Object.fromEntries(Object.entries(item).filter(([, v]) => v !== undefined)));

test("valid submissions parse back from their YAML with the same answers", () => {
  fc.assert(
    fc.property(submission, (s) => {
      const again = submissionSchema.parse(yamlToSubmission(submissionToYaml(s)));
      assert.equal(again.name, s.name);
      assert.equal(again.tagline, s.tagline);
      assert.deepEqual(again.kinds, s.kinds);
      assert.deepEqual(defined(again.sources), defined(s.sources));
      assert.deepEqual(defined(again.links), defined(s.links));
      assert.deepEqual(again.quotes, s.quotes);

      if (s.kinds.includes("contributor")) {
        assert.deepEqual(again.roles, s.roles);
      }

      // Tags are stored as slugs, and stay put from then on.
      assert.deepEqual(
        submissionSchema.parse(yamlToSubmission(submissionToYaml(again))).tags,
        again.tags
      );
    })
  );
});

const blank = fc.constantFrom("", "   ");

test("an incomplete draft becomes YAML with blank required keys, never placeholders", () => {
  fc.assert(
    fc.property(
      fc.record({
        kinds: fc.constantFrom<Submission["kinds"]>(
          ["alum"],
          ["contributor"],
          ["alum", "contributor"]
        ),
        name: fc.oneof(blank, words(3)),
        sources: fc.array(source, { maxLength: 2 }),
        tagline: fc.oneof(blank, tricky),
        tags: fc.array(words(2), { maxLength: 2 }),
      }),
      (draft) => {
        const name = draft.name.trim();
        const tagline = draft.tagline.trim();
        // SAFETY: draft mode is for exactly this incomplete shape.
        const text = submissionToYaml({ ...draft, name, tagline } as Submission, { draft: true });
        // SAFETY: submissionToYaml always renders a mapping of plain YAML values.
        const doc = load(text) as YamlMap;

        for (const key of ["name", "tagline", "tags"]) {
          assert.ok(key in doc, `${key} is listed`);
        }

        // The form gets back exactly what was typed: blanks stay blank.
        assert.equal(doc.name ?? "", name);
        assert.equal(doc.tagline ?? "", tagline);
        assert.deepEqual(yamlToSubmission(text).tags, draft.tags.map(slugify));
      }
    )
  );
});
