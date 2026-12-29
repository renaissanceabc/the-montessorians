// Invariants the code relies on but nothing else states. Each test names the
// invariant from docs/invariants.md. "Checked" tests run over the whole
// dataset (exhaustive for the data as it stands); "property" tests use
// fast-check over generated inputs. See docs/invariants.md for which is which.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import Ajv from "ajv";
import addFormats from "ajv-formats";
import {
  array,
  assert as fcAssert,
  asyncProperty,
  constantFrom,
  date as fcDate,
  integer,
  oneof,
  option,
  property,
  record,
  shuffledSubarray,
  string as fcString,
  stringMatching,
  subarray,
  uint8Array,
  webUrl,
} from "fast-check";
import { load } from "js-yaml";

import { getDailyProfile } from "./content/daily";
import { csvCell } from "./content/exports";
import { filterAndSortProfiles } from "./content/filter";
import { getAllOrganizations } from "./content/organizations";
import {
  getAllProfiles,
  getProfileBySlug,
  getProfileSummaries,
  getRelatedPeople,
  RELATION_INVERSE,
} from "./content/profiles";
import redirects from "./content/redirects.generated.json";
import {
  CONTRIBUTION_TYPES,
  CONTRIBUTOR_ROLES,
  EDUCATION_TYPES,
  LINK_TYPES,
  ORGANIZATION_TYPES,
  PROFILE_KINDS,
  RELATIONS,
  SOURCE_TYPES,
} from "./content/types";
import { createRateLimiter, readBodyWithLimit } from "./rate-limit";
import { nameScore } from "./reconcile";
import { fenceFor, issueBody, submissionSchema, submissionToYaml } from "./submission";
import { toTitleCase } from "./utils";

const ROOT = path.join(import.meta.dirname, "..", "..", "..");
const readJson = (file: string) => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf-8"));
const profileSchema = readJson("profile.schema.json");
const orgSchema = readJson("organization.schema.json");

const items = (node: { items: { properties: Record<string, { enum: string[] }> } }, key: string) =>
  node.items.properties[key].enum;

const day = (offset: number) =>
  new Date(Date.UTC(2000, 0, 1) + offset * 86_400_000).toISOString().slice(0, 10);

// I1: every TS enum matches the schema enum it mirrors.
describe("I1 TypeScript enums match the JSON Schemas", () => {
  const pairs: [string, readonly string[], string[]][] = [
    ["kind", PROFILE_KINDS, profileSchema.properties.kind.oneOf[0].enum],
    ["roles", CONTRIBUTOR_ROLES, profileSchema.properties.roles.items.enum],
    ["education", EDUCATION_TYPES, profileSchema.properties.education.items.enum],
    ["links.type", LINK_TYPES, items(profileSchema.properties.links, "type")],
    ["sources.type", SOURCE_TYPES, items(profileSchema.properties.sources, "type")],
    [
      "contributions.type",
      CONTRIBUTION_TYPES,
      items(profileSchema.properties.contributions, "type"),
    ],
    ["related.relation", RELATIONS, items(profileSchema.properties.related, "relation")],
    ["organization type", ORGANIZATION_TYPES, orgSchema.properties.type.enum],
  ];

  for (const [name, ts, schema] of pairs) {
    test(name, () => assert.deepEqual([...ts].toSorted(), [...schema].toSorted()));
  }
});

// I2: the relation inverse is an involution, so inferred relations are symmetric.
test("I2 RELATION_INVERSE is an involution over RELATIONS", () => {
  for (const relation of RELATIONS) {
    assert.equal(RELATION_INVERSE[RELATION_INVERSE[relation]], relation);
  }
});

test("I2 related people are symmetric across the dataset (checked)", () => {
  for (const profile of getAllProfiles()) {
    for (const rel of getRelatedPeople(profile)) {
      const other = getProfileBySlug(rel.slug);
      assert.ok(other, `${profile.slug} relates to missing ${rel.slug}`);
      const expected = rel.relation === "coauthor" ? "coauthor" : RELATION_INVERSE[rel.relation];
      assert.ok(
        getRelatedPeople(other).some((r) => r.slug === profile.slug && r.relation === expected),
        `${profile.slug} → ${rel.slug} (${rel.relation}) has no inverse ${expected}`
      );
    }
  }
});

// I3: displayed tag labels are derived from slugs, so they must match the vocabulary.
test("I3 every vocabulary label equals toTitleCase(slug) (checked)", () => {
  // SAFETY: scripts/validate.js requires every tags.yaml entry to have a slug and a label.
  const vocabulary = load(
    fs.readFileSync(path.join(ROOT, "data", "authority", "tags.yaml"), "utf-8")
  ) as { slug: string; label: string }[];

  for (const tag of vocabulary) {
    assert.equal(toTitleCase(tag.slug), tag.label, `tag ${tag.slug}`);
  }
});

// I4: every redirect lands on a page that exists, and none hides a live page.
test("I4 generated redirects resolve and shadow no live page (checked)", () => {
  const profiles = getAllProfiles();

  const pages = new Set([
    ...profiles.map((p) => `/${p.slug}`),
    ...getAllOrganizations().map((o) => `/organizations/${o.slug}`),
    ...profiles.flatMap((p) => p.tags.map((t) => `/tags/${t.slug}`)),
    ...[...profiles, ...getAllOrganizations()].map((r) => `/data/${r.id}`),
  ]);

  for (const { source, destination } of redirects) {
    assert.ok(pages.has(destination), `${source} → ${destination}, which is not a page`);
    assert.ok(!pages.has(source), `${source} redirects away a live page`);
  }
});

// I5: record dates are UTC, so string order is time order.
test("I5 addedAt and record dates are UTC ISO strings (checked)", () => {
  const UTC_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;

  for (const p of getAllProfiles()) {
    assert.match(p.addedAt, UTC_ISO, `${p.slug} addedAt`);

    for (const date of [p.recordDates?.created, p.recordDates?.modified].filter(Boolean)) {
      assert.match(String(date), UTC_ISO, `${p.slug} record date`);
    }
  }
});

test("I5 for UTC ISO strings, string order is time order (property)", () => {
  const date = fcDate({
    max: new Date("9999-12-31T23:59:59.999Z"),
    min: new Date("1000-01-01T00:00:00.000Z"),
    noInvalidDate: true,
  });

  fcAssert(
    property(date, date, (a, b) => {
      const [x, y] = [a.toISOString(), b.toISOString()];

      return x < y === a.getTime() < b.getTime() && (x === y) === (a.getTime() === b.getTime());
    })
  );
});

// I6: listing order depends only on the options, never on the input order.
test("I6 filterAndSortProfiles is independent of input order (property over the dataset)", () => {
  const summaries = getProfileSummaries();

  const options = record({
    orderBy: constantFrom("latest", "alphabetical", "contributions", "trending" as const),
    search: option(constantFrom("ma", "montessori", "school", "a"), { nil: undefined }),
    sortBy: constantFrom("asc", "desc" as const),
  });

  const slugs = (list: typeof summaries) => list.map((p) => p.slug);
  fcAssert(
    property(
      shuffledSubarray(summaries, { minLength: summaries.length }),
      options,
      (shuffled, opts) => {
        assert.deepEqual(
          slugs(filterAndSortProfiles(shuffled, opts)),
          slugs(filterAndSortProfiles(summaries, opts))
        );
      }
    ),
    { numRuns: 200 }
  );
});

// I7: reconciliation scores are symmetric, bounded, and a name matches itself.
describe("I7 nameScore", () => {
  const name = oneof(
    fcString(),
    fcString({ unit: "grapheme" }),
    constantFrom("馬友友", "Lillard, Angeline Stoll", "José Martí")
  );

  test("is symmetric and within 0–100 (property)", () => {
    fcAssert(
      property(name, name, (a, b) => {
        const score = nameScore(a, b);

        return score === nameScore(b, a) && score >= 0 && score <= 100;
      }),
      { numRuns: 2000 }
    );
  });
  test("scores 100 for any name with a letter or digit, in any script (property)", () => {
    fcAssert(
      property(
        // A letter or digit that survives compatibility decomposition (NFKD).
        name.filter((n) => /[\p{L}\p{N}]/u.test(n.normalize("NFKD").replaceAll(/\p{M}/gu, ""))),
        (n) => nameScore(n, n) === 100
      ),
      { numRuns: 2000 }
    );
  });
  test("matches every name and variant in the dataset to itself (checked)", () => {
    for (const p of getAllProfiles()) {
      for (const n of [p.name, ...p.nameVariants]) {
        assert.equal(nameScore(n, n), 100, `${p.slug}: ${n}`);
      }
    }
  });
});

// I8: the sliding window never lets more than `limit` requests through in any window.
test("I8 rate limiter allows at most `limit` per window (property)", () => {
  fcAssert(
    property(
      integer({ max: 5, min: 1 }),
      integer({ max: 1000, min: 1 }),
      array(integer({ max: 200, min: 0 }), { maxLength: 60 }),
      (limit, windowMs, gaps) => {
        const limiter = createRateLimiter({ limit, windowMs });
        const allowed: number[] = [];
        let now = 0;

        for (const gap of gaps) {
          now += gap;

          if (limiter.check("ip", now).allowed) {
            allowed.push(now);
          }
        }

        return allowed.every(
          (t, i) => allowed.slice(i).filter((u) => u - t < windowMs).length <= limit
        );
      }
    )
  );
});

// I9: the body reader returns the whole body exactly when it fits.
test("I9 readBodyWithLimit returns the body iff it fits (property)", async () => {
  await fcAssert(
    asyncProperty(
      array(uint8Array({ maxLength: 40 }), { maxLength: 8 }),
      integer({ max: 200, min: 0 }),
      async (chunks, maxBytes) => {
        const total = chunks.reduce((n, c) => n + c.byteLength, 0);

        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            for (const chunk of chunks) {
              controller.enqueue(chunk);
            }

            controller.close();
          },
        });

        // SAFETY: `duplex` is required for a streamed body but missing from the DOM RequestInit type.
        const request = new Request("https://example.com", {
          body,
          duplex: "half",
          method: "POST",
        } as RequestInit);

        try {
          const text = await readBodyWithLimit(request, maxBytes);

          return total <= maxBytes && text === new TextDecoder().decode(Buffer.concat(chunks));
        } catch {
          return total > maxBytes;
        }
      }
    )
  );
});

// I10: one CSV cell is one RFC 4180 field: unquoting gives back the text, and
// an unquoted cell holds no separator.
test("I10 csvCell is a lossless RFC 4180 field (property)", () => {
  const text = fcString({ unit: constantFrom("a", ",", '"', "\n", "\r", " ", "é") });
  fcAssert(
    property(text, (value) => {
      const cell = csvCell(value);

      if (cell.startsWith('"')) {
        return cell.endsWith('"') && cell.slice(1, -1).replaceAll('""', '"') === value;
      }

      return cell === value && !/[",\r\n]/u.test(cell);
    })
  );
});

// I11: within one dataset, n consecutive days feature n different alumni.
test("I11 any window of n days features each of the n alumni once (property)", () => {
  const n = getAllProfiles("alum").length;
  fcAssert(
    property(integer({ max: 100_000, min: 0 }), (start) => {
      const featured = new Set(
        Array.from({ length: n }, (_, i) => getDailyProfile(day(start + i))?.slug)
      );

      return featured.size === n;
    }),
    { numRuns: 20 }
  );
});

// I12: what the contribute form produces is a valid profile once a maintainer
// adds the id, for any name with a Latin letter or digit (see docs/invariants.md
// for names without one).
describe("I12 submissions", () => {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  const validateProfile = ajv.compile(profileSchema);
  const word = stringMatching(/^[A-Za-z][A-Za-z ]{1,20}$/u);

  // Units include whole fence lines, so a typed fence turns up often.
  const text = fcString({
    maxLength: 12,
    unit: constantFrom("a", "B", " ", "`", "@x", "\n", ".", "é", "#", "\n```\n", "\n  ````\n"),
  });

  const submission = record(
    {
      affiliations: array(record({ name: word, role: option(word, { nil: undefined }) }), {
        maxLength: 2,
      }),
      bio: option(text, { nil: undefined }),
      // The API takes any JSON, so these go beyond what the form offers.
      contributions: array(
        record({ title: word, type: constantFrom(...CONTRIBUTION_TYPES, "podcast") }),
        { maxLength: 2 }
      ),
      kinds: constantFrom(["alum"], ["contributor"], ["alum", "contributor"]),
      links: array(
        record({
          type: constantFrom(...LINK_TYPES),
          url: webUrl({ validSchemes: ["https"] }),
        }),
        { maxLength: 2 }
      ),
      name: word,
      roles: subarray([...CONTRIBUTOR_ROLES], { minLength: 1 }),
      schools: array(record({ name: word, role: option(word, { nil: undefined }) }), {
        maxLength: 2,
      }),
      sources: array(
        record({
          note: word,
          type: constantFrom(...SOURCE_TYPES),
          url: webUrl({ validSchemes: ["https"] }),
        }),
        { maxLength: 2, minLength: 1 }
      ),
      tagline: word,
      tags: array(word, { maxLength: 3, minLength: 1 }),
    },
    { requiredKeys: ["kinds", "name", "sources", "tagline", "tags", "roles"] }
  );

  test("submissionToYaml output passes profile.schema.json (property)", () => {
    fcAssert(
      property(submission, (input) => {
        const parsed = submissionSchema.safeParse(input);

        if (!parsed.success) {
          return;
        }

        const yaml = submissionToYaml(parsed.data).replace("id: #", "id: tm0000001 #");
        const ok = validateProfile(load(yaml));
        assert.ok(ok, `${JSON.stringify(validateProfile.errors)}\n${yaml}`);
      })
    );
  });

  test("the issue's YAML block can't be closed by what the person typed (property)", () => {
    // CommonMark closes a backtick fence at a line of up to 3 spaces and a run
    // of at least as many backticks, with nothing after it.
    fcAssert(
      property(submission, (input) => {
        const parsed = submissionSchema.safeParse(input);

        if (!parsed.success) {
          return;
        }

        const yaml = submissionToYaml(parsed.data).trimEnd();
        const fence = fenceFor(yaml);
        const lines = issueBody(parsed.data).split("\n");
        const open = lines.indexOf(`${fence}yaml`);

        const closes = (line: string) =>
          new RegExp(`^ {0,3}\`{${fence.length},}\\s*$`, "u").test(line);

        const close = lines.findIndex((line, i) => i > open && closes(line));
        assert.equal(lines.slice(open + 1, close).join("\n"), yaml);
      })
    );
  });

  test("rejects non-http links", () => {
    const base = {
      kinds: ["alum"],
      name: "Jane Doe",
      sources: [{ type: "article", url: "https://example.com" }],
      tagline: "Engineer",
      tags: ["educator"],
    };

    for (const url of [`${"javascript"}:alert(1)`, "data:text/html,hi", "ftp://example.com"]) {
      assert.equal(
        submissionSchema.safeParse({ ...base, links: [{ type: "website", url }] }).success,
        false,
        url
      );
    }
  });
});
