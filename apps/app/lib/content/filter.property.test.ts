// Regression properties for bugs fixed in directory sorting and search:
// - "order the feed by instant, not by date string" (7181ba18): addedAt comes
//   from git with each committer's UTC offset. The directory's own "Recently
//   added" sort still compared strings until this test found it.
// - "sort by date added without pinning maria and mario first" (5bd25abd) and
//   "pin maria and mario montessori first in recently added" (#44): pinning
//   applies to the newest-first date order only.
// - "match every word of a search, across fields" (#74): "ma cellist" found
//   nobody when the words matched different fields.

import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";

import { compareInstants, filterAndSortProfiles, normalizeSearch, searchRank } from "./filter";
import type { ProfileSummary } from "./types";

const MINUTE_MS = 60_000;
const word = fc.stringMatching(/^[a-z]{2,8}$/u);
const phrase = fc.array(word, { maxLength: 3, minLength: 1 }).map((w) => w.join(" "));

/** An ISO timestamp for `ms`, written in a UTC offset of `offsetMinutes`, as git prints it. */
const isoWithOffset = (ms: number, offsetMinutes: number): string => {
  const local = new Date(ms + offsetMinutes * MINUTE_MS).toISOString().slice(0, 19);

  if (offsetMinutes === 0) {
    return `${local}Z`;
  }

  const sign = offsetMinutes > 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");

  return `${local}${sign}${hh}:${mm}`;
};

const timestamp = fc
  .tuple(
    // A few hours apart at most, so offsets regularly flip the string order.
    fc.integer({ max: 6 * 60, min: 0 }),
    fc.constantFrom(0, 60, 120, 330, 540, -240, -300, -420, -600)
  )
  .map(([minutes, offset]) => isoWithOffset(Date.UTC(2026, 0, 1) + minutes * MINUTE_MS, offset));

const orgRef = fc.record({
  organization: word,
  organizationName: phrase,
  organizationNameVariants: fc.option(fc.array(phrase, { maxLength: 2 }), { nil: undefined }),
  organizationShortName: fc.option(word, { nil: undefined }),
});

const profileArb: fc.Arbitrary<Omit<ProfileSummary, "slug">> = fc.record({
  addedAt: timestamp,
  affiliations: fc.array(orgRef, { maxLength: 2 }),
  birthYear: fc.constant(null),
  contributionCount: fc.nat({ max: 5 }),
  deathYear: fc.constant(null),
  imageUrl: fc.constant(null),
  kinds: fc.constantFrom<ProfileSummary["kinds"]>(
    ["alum"],
    ["contributor"],
    ["alum", "contributor"]
  ),
  name: phrase,
  nameAuthorized: fc.option(phrase, { nil: null }),
  nameVariants: fc.array(phrase, { maxLength: 2 }),
  pinned: fc.boolean(),
  roles: fc.constant([]),
  schools: fc.array(orgRef, { maxLength: 2 }),
  tagline: fc.option(phrase, { nil: null }),
  tags: fc.array(
    word.map((w) => ({ label: w, slug: w })),
    { maxLength: 3 }
  ),
  verification: fc.constant(null),
});

/** Profiles with unique slugs, as the dataset guarantees. */
const profiles = fc
  .array(profileArb, { maxLength: 12 })
  .map((list) => list.map((p, i): ProfileSummary => ({ ...p, slug: `p${i}` })));

test("compareInstants orders timestamps by instant, across UTC offsets", () => {
  const offset = fc.integer({ max: 14 * 60, min: -12 * 60 });
  const ms = fc.integer({ max: Date.UTC(2030, 0, 1), min: Date.UTC(2000, 0, 1) });
  fc.assert(
    fc.property(ms, offset, ms, offset, (a, oa, b, ob) => {
      assert.equal(
        Math.sign(compareInstants(isoWithOffset(a, oa), isoWithOffset(b, ob))),
        Math.sign(Math.floor(a / 1000) - Math.floor(b / 1000))
      );
    })
  );
});

const sortBy = fc.constantFrom("asc" as const, "desc" as const);

test("by date added, the order follows the instant, whatever offset each date was written in", () => {
  fc.assert(
    fc.property(profiles, sortBy, (list, dir) => {
      const out = filterAndSortProfiles(list, { orderBy: "latest", sortBy: dir });

      // Pinned people lead the newest-first order; compare within each group.
      for (const group of [out.filter((p) => p.pinned), out.filter((p) => !p.pinned)]) {
        for (let i = 1; i < group.length; i += 1) {
          const step = compareInstants(group[i - 1].addedAt, group[i].addedAt);
          assert.ok(
            dir === "asc" ? step <= 0 : step >= 0,
            `${group[i - 1].addedAt} vs ${group[i].addedAt}`
          );
        }
      }
    })
  );
});

test("pinned people come first in newest-first order, ahead of anyone added later", () => {
  fc.assert(
    fc.property(profiles, (list) => {
      const out = filterAndSortProfiles(list, { orderBy: "latest", sortBy: "desc" });
      const firstUnpinned = out.findIndex((p) => !p.pinned);

      if (firstUnpinned !== -1) {
        assert.equal(
          out.slice(firstUnpinned).some((p) => p.pinned),
          false
        );
      }
    })
  );
});

test("pinning changes no other order", () => {
  const unpinnedOrders = [
    { orderBy: "latest", sortBy: "asc" },
    { orderBy: "alphabetical", sortBy: "asc" },
    { orderBy: "alphabetical", sortBy: "desc" },
    { orderBy: "contributions", sortBy: "desc" },
  ] as const;

  fc.assert(
    fc.property(profiles, fc.constantFrom(...unpinnedOrders), (list, options) => {
      const slugs = (l: ProfileSummary[]) => filterAndSortProfiles(l, options).map((p) => p.slug);
      assert.deepEqual(slugs(list), slugs(list.map((p) => ({ ...p, pinned: false }))));
    })
  );
});

/** Every field search reads, as one list. */
const searchable = (p: ProfileSummary): string[] =>
  [
    p.name,
    p.nameAuthorized,
    ...p.nameVariants,
    p.tagline,
    ...p.tags.map((t) => t.label),
    ...[...p.schools, ...p.affiliations].flatMap((r) => [
      r.organizationName,
      r.organizationShortName,
      ...(r.organizationNameVariants ?? []),
    ]),
  ].filter((f): f is string => Boolean(f));

/** A query made of pieces of words from any of the profile's fields, in any order. */
const queryFor = (p: ProfileSummary) =>
  fc
    .array(
      fc
        .constantFrom(...searchable(p).flatMap((f) => f.split(" ")))
        .chain((w) =>
          fc
            .tuple(fc.nat({ max: w.length - 1 }), fc.nat({ max: w.length - 1 }))
            .map(([a, b]) => w.slice(Math.min(a, b), Math.max(a, b) + 1))
        ),
      { maxLength: 4, minLength: 1 }
    )
    .map((pieces) => pieces.join(" "));

test("a profile is found by any words taken from its fields, even from different fields", () => {
  fc.assert(
    fc.property(
      profileArb.chain((p) => {
        const profile = { ...p, slug: "p" };

        return fc.tuple(fc.constant(profile), queryFor(profile));
      }),
      ([profile, query]) => {
        assert.notEqual(searchRank(profile, query), null, `"${query}"`);
      }
    )
  );
});

test("whether a profile is found doesn't depend on word order", () => {
  fc.assert(
    fc.property(
      profileArb,
      fc.uniqueArray(word, { maxLength: 4, minLength: 2 }).chain((words) =>
        fc
          .shuffledSubarray(words, { minLength: words.length })
          .filter((order) => order.some((w, i) => w !== words[i]))
          .map((order) => ({ order, words }))
      ),
      (p, { words, order }) => {
        const profile = { ...p, name: words[0], slug: "p", tagline: words.slice(1).join(" ") };

        for (const query of [words, order]) {
          assert.notEqual(searchRank(profile, query.join(" ")), null);
          assert.equal(searchRank(profile, [...query, "404"].join(" ")), null);
        }
      }
    )
  );
});

test("search only narrows the list, and name matches come before other matches", () => {
  fc.assert(
    fc.property(profiles, phrase, profileArb, (random, search, sample) => {
      const other = {
        ...sample,
        name: "0",
        nameAuthorized: null,
        nameVariants: [],
        slug: "other",
        tagline: search,
      };

      const list = [other, ...random, { ...sample, name: search, slug: "name" }];
      const out = filterAndSortProfiles(list, { search });
      const slugs = out.map((p) => p.slug);
      assert.ok(slugs.includes("name") && slugs.includes("other"));
      assert.ok(slugs.indexOf("name") < slugs.indexOf("other"));
      assert.equal(new Set(slugs).size, slugs.length);
      assert.ok(slugs.every((s) => list.some((p) => p.slug === s)));
      const ranks = out.map((p) => searchRank(p, search));
      assert.ok(ranks.every((r) => r !== null));
      const firstOther = ranks.indexOf("other");
      assert.ok(firstOther === -1 || !ranks.slice(firstOther).includes("name"));
    })
  );
});

test("search ignores case and accents", () => {
  fc.assert(
    fc.property(phrase, (name) => {
      const accented = name.replaceAll("e", "é").toUpperCase();
      assert.equal(normalizeSearch(accented), normalizeSearch(name));
    })
  );
});
