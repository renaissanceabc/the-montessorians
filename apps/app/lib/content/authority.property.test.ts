// Regression property for "drop unnecessary url parsing" (#56): DOI and ISBN
// hosts are now named without parsing a URL. The host shown beside a
// contribution must still be the host its link goes to, for any contribution.

import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";

import { contributionHost, contributionUrl } from "./authority";
import type { Contribution } from "./types";

const WWW_REGEX = /^www\./u;

const doi = fc
  .tuple(fc.integer({ max: 99_999, min: 1000 }), fc.stringMatching(/^[A-Za-z0-9.()/_-]{1,20}$/u))
  .map(([registrant, suffix]) => `10.${registrant}/${suffix}`);

const isbn = fc.stringMatching(/^(?:97[89])?\d{9}[\dX]$/u);

const url = fc.oneof(
  fc.webUrl({ validSchemes: ["http", "https"] }),
  fc.webUrl().map((u) => u.replace("://", "://www."))
);

const contribution: fc.Arbitrary<Contribution> = fc.record(
  {
    doi,
    isbn,
    title: fc.string({ minLength: 1 }),
    type: fc.constant("article" as const),
    url,
  },
  { requiredKeys: ["title", "type"] }
);

test("the host beside a contribution is the host of its link", () => {
  fc.assert(
    fc.property(contribution, (c) => {
      const href = contributionUrl(c);
      const expected = href ? new URL(href).hostname.replace(WWW_REGEX, "") : null;
      assert.equal(contributionHost(c), expected);
    })
  );
});
