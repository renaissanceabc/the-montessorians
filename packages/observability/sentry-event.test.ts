import { expect, it } from "bun:test";

import { errorEvent } from "./sentry-event";

it("retains the active trace ID and error location without request or exception content", () => {
  const sensitive = "private-fixture";
  const traceId = "a".repeat(32);

  const event = errorEvent(
    {
      breadcrumbs: [{ message: sensitive }],
      exception: {
        values: [
          {
            stacktrace: {
              frames: [{ filename: `app.js?${sensitive}`, lineno: 42, vars: { sensitive } }],
            },
            type: "TypeError",
            value: sensitive,
          },
        ],
      },
      extra: { sensitive },
      message: sensitive,
      request: {
        data: { sensitive },
        headers: { authorization: sensitive },
        query_string: sensitive,
      },
      tags: { sensitive },
      type: undefined,
      user: { username: sensitive },
    },
    traceId
  );

  expect(event.tags?.trace_id).toBe(traceId);
  expect(event.exception?.values?.[0]?.stacktrace?.frames?.[0]?.lineno).toBe(42);
  expect(JSON.stringify(event)).not.toContain(sensitive);
});
