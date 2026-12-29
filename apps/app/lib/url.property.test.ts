// Regression properties for share links and URL handling:
// - "drop unnecessary url parsing" (#56): addUtmParamsToUrl resolves relative
//   paths in one parse and must keep everything else about the URL.
// - "plain share text on profiles" (4302f4b0): the share text reaches each
//   platform exactly as written, whatever characters a name holds.

import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";

import { addUtmParamsToUrl, getShareUrl } from "./url";
import { siteUrl } from "./utils";

const UTM_KEYS = new Set(["utm_campaign", "utm_medium", "utm_source"]);

const utm = fc.record({
  campaign: fc.string({ minLength: 1 }),
  medium: fc.string({ minLength: 1 }),
  source: fc.string({ minLength: 1 }),
});

const segment = fc.stringMatching(/^[a-z0-9-]{1,12}$/u);
const path = fc.array(segment, { maxLength: 3 }).map((s) => `/${s.join("/")}`);
const query = fc.array(fc.tuple(segment, fc.string()), { maxLength: 3 });

const absolute = fc
  .tuple(fc.webUrl({ validSchemes: ["https"], withFragments: true }), query)
  .map(([base, params]) => {
    const url = new URL(base);

    for (const [k, v] of params) {
      url.searchParams.append(k, v);
    }

    return url.toString();
  });

/** Everything about a URL except its utm_* parameters. */
const withoutUtm = (raw: string) => {
  const url = new URL(raw);
  const rest = [...url.searchParams].filter(([k]) => !UTM_KEYS.has(k));

  return { hash: url.hash, origin: url.origin, pathname: url.pathname, rest };
};

test("utm parameters are set, and the rest of an absolute URL is kept", () => {
  fc.assert(
    fc.property(absolute, utm, (raw, params) => {
      const out = new URL(addUtmParamsToUrl(raw, params));
      assert.equal(out.searchParams.get("utm_source"), params.source);
      assert.equal(out.searchParams.get("utm_medium"), params.medium);
      assert.equal(out.searchParams.get("utm_campaign"), params.campaign);
      assert.deepEqual(withoutUtm(out.toString()), withoutUtm(raw));
    })
  );
});

test("a relative path resolves against the site URL", () => {
  fc.assert(
    fc.property(path, utm, (p, params) => {
      const out = new URL(addUtmParamsToUrl(p, params));
      assert.equal(out.origin, new URL(siteUrl).origin);
      assert.equal(out.pathname, p);
    })
  );
});

test("decorating twice is the same as decorating once", () => {
  fc.assert(
    fc.property(fc.oneof(absolute, path), utm, (raw, params) => {
      const once = addUtmParamsToUrl(raw, params);
      assert.equal(addUtmParamsToUrl(once, params), once);
    })
  );
});

const platform = fc.constantFrom<Parameters<typeof getShareUrl>[0]>(
  "Facebook",
  "LinkedIn",
  "Threads",
  "X"
);

// Names with the characters that break hand-built query strings.
const shareText = fc.oneof(
  fc.string(),
  fc
    .array(fc.constantFrom("&", "=", "#", "+", "%", "?", " ", "O'Hara", "Yo-Yo Ma", "José", "/"))
    .map((p) => p.join(""))
);

test("share links carry the page URL and the text exactly", () => {
  fc.assert(
    fc.property(platform, path, shareText, (name, p, text) => {
      const share = new URL(getShareUrl(name, p, text));
      const params = share.searchParams;
      const shared = new URL(params.get("u") ?? params.get("url") ?? "");
      assert.equal(shared.pathname, p);
      assert.equal(shared.searchParams.get("utm_source"), name.toLowerCase());

      if (name !== "Facebook") {
        assert.equal(params.get(name === "LinkedIn" ? "title" : "text"), text);
      }
    })
  );
});
