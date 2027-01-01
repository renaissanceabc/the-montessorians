// Regression properties for "return 404 from OG route for missing or
// .png-suffixed slugs" (#33): crawlers request /api/og/{slug}.png, and the
// [slug] param arrives with the extension still on.

import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";

import { normalizeOgSlug } from "./og-slug";

const slug = fc.stringMatching(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);

const imageExt = fc
  .constantFrom("png", "jpg", "jpeg", "webp", "gif")
  .chain((ext) =>
    fc
      .array(fc.boolean(), { maxLength: ext.length, minLength: ext.length })
      .map((upper) => [...ext].map((c, i) => (upper[i] ? c.toUpperCase() : c)).join(""))
  );

test("any slug with an image extension, in any case, maps back to the slug", () => {
  fc.assert(
    fc.property(slug, imageExt, (s, ext) => {
      assert.equal(normalizeOgSlug(`${s}.${ext}`), s);
    })
  );
});

test("bare slugs are left alone, so normalizing is idempotent", () => {
  fc.assert(
    fc.property(slug, (s) => {
      assert.equal(normalizeOgSlug(s), s);
      assert.equal(normalizeOgSlug(normalizeOgSlug(s)), normalizeOgSlug(s));
    })
  );
});

test("only a final image extension is stripped", () => {
  fc.assert(
    fc.property(slug, imageExt, fc.stringMatching(/^[a-z]{1,5}$/u), (s, ext, tail) => {
      fc.pre(!["png", "jpg", "jpeg", "webp", "gif"].includes(tail));
      const name = `${s}.${ext}.${tail}`;
      assert.equal(normalizeOgSlug(name), name);
    })
  );
});
