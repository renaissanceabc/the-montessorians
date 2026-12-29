import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { dump, load } from "js-yaml";

import {
  fitsForm,
  githubSubmission,
  newOrganizations,
  parseSubmissionYaml,
  submissionSchema,
  submissionToYaml,
  yamlToSubmission,
} from "./submission";
import type { YamlMap } from "./submission";

const alum = {
  kinds: ["alum"],
  name: "Jane Doe",
  sources: [{ type: "article", url: "https://example.com/jane" }],
  tagline: "Engineer and author",
  tags: ["Engineer", "author"],
};

describe("submission", () => {
  test("requires a link for published sources and a note for personal knowledge", () => {
    assert.equal(submissionSchema.safeParse(alum).success, true);
    assert.equal(
      submissionSchema.safeParse({ ...alum, sources: [{ type: "article" }] }).success,
      false
    );
    assert.equal(
      submissionSchema.safeParse({
        ...alum,
        sources: [{ note: "Classmate", type: "personal-knowledge" }],
      }).success,
      true
    );
  });

  test("contributors need a role", () => {
    assert.equal(submissionSchema.safeParse({ ...alum, kinds: ["contributor"] }).success, false);
    assert.equal(
      submissionSchema.safeParse({ ...alum, kinds: ["contributor"], roles: ["author"] }).success,
      true
    );
  });

  test("renders profile YAML with a slug and slugged tags, and parses it back", () => {
    const parsed = submissionSchema.parse(alum);
    const text = submissionToYaml(parsed);
    // SAFETY: submissionToYaml always renders a mapping of plain YAML values.
    const doc = load(text) as YamlMap;
    assert.equal(doc.slug, "jane-doe");
    assert.deepEqual(doc.tags, ["engineer", "author"]);
    assert.equal(doc.id, null);
    assert.equal(submissionSchema.safeParse(yamlToSubmission(text)).success, true);
  });

  test("someone who is both gets a kind list, and new organizations are flagged", () => {
    const parsed = submissionSchema.parse({
      ...alum,
      affiliations: [
        { name: "Example Training Center" },
        { name: "AMI", organization: "association-montessori-internationale" },
      ],
      kinds: ["alum", "contributor"],
      roles: ["trainer"],
    });

    // SAFETY: submissionToYaml always renders a mapping of plain YAML values.
    const doc = load(submissionToYaml(parsed)) as YamlMap;
    assert.deepEqual(doc.kind, ["alum", "contributor"]);
    assert.deepEqual(doc.affiliations, [
      { organization: "example-training-center" },
      { organization: "association-montessori-internationale" },
    ]);
    assert.deepEqual(newOrganizations(parsed), ["Example Training Center"]);

    // YAML mode round-trips: known slugs stay linked, unknown ones become new organizations.
    const known = new Map([["association-montessori-internationale", "AMI"]]);
    const again = submissionSchema.parse(yamlToSubmission(submissionToYaml(parsed), known));
    assert.deepEqual(newOrganizations(again), ["Example Training Center"]);
    assert.equal(again.affiliations?.[1].organization, "association-montessori-internationale");
  });
});

describe("contribution drafts", () => {
  const simple = submissionSchema.parse({ ...alum, tags: ["engineer"] });
  const profile = submissionToYaml(simple);

  test("keeps malformed rows out of form controls", () => {
    for (const field of [
      "sources: [null]",
      "links: [null]",
      "sources: [{type: article, url: 3}]",
      "tags: [null]",
      "kind: [invalid]",
      "schools: [null]",
    ]) {
      // SAFETY: every fixture above is a single YAML mapping.
      const text = dump({ ...simple, ...(load(field) as YamlMap) });
      const result = parseSubmissionYaml(text);
      assert.equal(result.submission, undefined, field);
      assert.ok(result.errors.length, field);
    }
  });

  test("switches only when every YAML field survives the form", () => {
    assert.ok(fitsForm(profile, simple));
    assert.ok(parseSubmissionYaml("name: Jane Doe").errors.length);
    assert.match(parseSubmissionYaml("name: [").errors[0], /^Line /u);

    for (const extra of [
      "quotes: [First, Second]",
      "montessori_notes: More",
      "contributions: [{title: Work, type: book}]",
      "custom: true",
    ]) {
      assert.equal(fitsForm(profile + extra, simple), false, extra);
    }

    assert.equal(
      fitsForm(
        profile.replace(
          "status:",
          "  - type: article\n    url: https://example.com/second\nstatus:"
        ),
        simple
      ),
      false
    );
  });

  test("prefills the template with the exact current YAML and both kinds", () => {
    const both = submissionSchema.parse({
      ...alum,
      kinds: ["alum", "contributor"],
      roles: ["researcher", "author"],
      quotes: ["First", "Second"],
      education_notes: "School",
      montessori_notes: "Work",
      contributions: [{ title: "Title", type: "book" }],
      sources: [...alum.sources, { type: "personal-knowledge", note: "Classmate" }],
    });

    const text = `${submissionToYaml(both)}# Additional context`;
    const result = githubSubmission(text, both);
    assert.ok(result.prefilled);
    const url = new URL(result.url);
    assert.equal(url.searchParams.get("template"), "01_profile_request.yml");
    assert.equal(url.searchParams.get("kind"), "Both");
    assert.equal(url.searchParams.get("roles"), "researcher, author");
    assert.equal(url.searchParams.get("source_type"), "article");
    assert.equal(url.searchParams.get("profile"), text);
    assert.equal(fitsForm(text, simple), false);
  });

  test("offers the intact draft separately when incomplete or too long after encoding", () => {
    const long = `${profile}# ${"字".repeat(300)}`;

    for (const result of [githubSubmission("name: ["), githubSubmission(long, simple)]) {
      assert.equal(result.prefilled, false);
      assert.deepEqual([...new URL(result.url).searchParams.keys()], ["template"]);
    }

    assert.equal(githubSubmission(long, simple).profile, long);
  });
});
