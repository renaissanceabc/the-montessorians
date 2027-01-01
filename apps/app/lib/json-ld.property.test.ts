// Regression properties for "escape < in JSON-LD to prevent script-tag
// breakout" (652c0ed8). Record text (names, taglines, notes) is inlined into
// <script type="application/ld+json">, so a `</script>` in it must not end the
// element.

import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";

import { jsonLdHtml } from "./json-ld";

// Strings that lean on the characters that matter inside a script element.
const htmlish = fc.oneof(
  fc.string(),
  fc
    .array(fc.constantFrom("<", ">", "/", "!", "-", "script", "SCRIPT", "&", '"', "\\", "a", " "))
    .map((parts) => parts.join("")),
  fc.constantFrom("</script>", "</SCRIPT >", "<!--", "<script>alert(1)</script>")
);

const jsonLd = fc
  .jsonValue()
  .chain((base) =>
    fc
      .dictionary(htmlish, fc.oneof(htmlish, fc.array(htmlish)))
      .map((extra) => ({ base, ...extra }))
  );

test("the script body never contains <, so nothing can close the element or open a comment", () => {
  fc.assert(
    fc.property(jsonLd, (value) => {
      assert.equal(jsonLdHtml(value).includes("<"), false);
    })
  );
});

test("the script body parses back to the same JSON", () => {
  fc.assert(
    fc.property(jsonLd, (value) => {
      assert.equal(JSON.stringify(JSON.parse(jsonLdHtml(value))), JSON.stringify(value));
    })
  );
});
