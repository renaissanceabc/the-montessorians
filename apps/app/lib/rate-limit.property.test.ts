// Regression properties for the contribute endpoint's guards:
// - "cap the submission body before the botid check" (697d2b96): the 32 KB cap
//   is enforced while reading, whatever Content-Length claims and however the
//   body is chunked.
// - "allow 20 submissions an hour" (5f912900): the limiter allows exactly
//   `limit` requests in any window, per key, and says when to retry.

import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";

import { BodyTooLargeError, createRateLimiter, readBodyWithLimit } from "./rate-limit";

/** Gaps between requests, from a burst to well past the window. */
const schedule = (windowMs: number) =>
  fc.array(
    fc.record({
      // Exact window edges too, where an off-by-one would show.
      gap: fc.oneof(fc.nat({ max: 10 }), fc.nat({ max: windowMs * 2 }), fc.constant(windowMs)),
      key: fc.constantFrom("a", "b", "c"),
    }),
    { maxLength: 80 }
  );

test("the limiter matches a sliding-window model, key by key", () => {
  fc.assert(
    fc.property(
      fc.integer({ max: 25, min: 1 }),
      fc
        .integer({ max: 10_000, min: 1000 })
        .chain((windowMs) => fc.tuple(fc.constant(windowMs), schedule(windowMs))),
      (limit, [windowMs, requests]) => {
        const limiter = createRateLimiter({ limit, windowMs });
        const allowedAt = new Map<string, number[]>();
        let clock = 0;

        for (const { gap, key } of requests) {
          clock += gap;
          const now = clock;
          const recent = (allowedAt.get(key) ?? []).filter((t) => now - t < windowMs);
          const expected = recent.length < limit;
          const result = limiter.check(key, now);
          assert.equal(result.allowed, expected);

          if (expected) {
            recent.push(now);
            assert.equal(result.remaining, limit - recent.length);
            assert.equal(result.retryAfter, 0);
          } else {
            assert.equal(result.remaining, 0);
            // Waiting retryAfter seconds is always enough, and never more than the window.
            assert.ok(result.retryAfter >= 1);
            assert.ok(result.retryAfter * 1000 >= recent[0] + windowMs - now);
            assert.ok(result.retryAfter <= Math.ceil(windowMs / 1000));
          }

          allowedAt.set(key, recent);
        }
      }
    )
  );
});

/** A request whose body arrives in the given chunks, with an optional Content-Length. */
const requestWith = (chunks: Uint8Array[], contentLength?: string) =>
  new Request("https://example.com/api/submit", {
    body: new ReadableStream({
      start(controller) {
        for (const chunk of chunks) {
          controller.enqueue(chunk);
        }

        controller.close();
      },
    }),
    // @ts-expect-error -- Node needs duplex for a streamed body; Request's type predates it.
    duplex: "half",
    headers: contentLength === undefined ? {} : { "content-length": contentLength },
    method: "POST",
  });

const encoder = new TextEncoder();

test("bodies up to the cap are read in full; anything over it is refused, even with a missing or zero Content-Length", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.string({ maxLength: 40, unit: "grapheme" }), { maxLength: 8 }),
      // The cap lands near the body's size, where an off-by-one would show.
      fc.integer({ max: 3, min: -3 }),
      fc.constantFrom("honest", "missing", "zero", "over-cap"),
      async (parts, slack, header) => {
        const chunks = parts.map((p) => encoder.encode(p));
        const size = chunks.reduce((n, c) => n + c.byteLength, 0);
        const maxBytes = Math.max(0, size + slack);

        const contentLength = {
          honest: String(size),
          missing: undefined,
          "over-cap": String(maxBytes + 1),
          zero: "0",
        }[header];

        const read = readBodyWithLimit(requestWith(chunks, contentLength), maxBytes);

        // A declared length over the cap is refused before reading.
        if (size <= maxBytes && header !== "over-cap") {
          assert.equal(await read, parts.join(""));
        } else {
          await assert.rejects(read, BodyTooLargeError);
        }
      }
    )
  );
});
