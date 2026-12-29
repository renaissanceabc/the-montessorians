import { expect, it } from "bun:test";

import { sanitizeReplay } from "./replay";
import type { Envelope } from "./replay";

it("removes search content from replay metadata and the initial recording", () => {
  const href = "https://example.invalid/discover?q=private-fixture";
  const recording = `{}\n${JSON.stringify([{ data: { href, width: 375 }, type: 4 }])}`;

  const envelope: Envelope = [
    {},
    [
      [
        { type: "replay_event" },
        {
          error_ids: [],
          replay_id: "a".repeat(32),
          replay_type: "session",
          segment_id: 0,
          trace_ids: [],
          type: "replay_event",
          urls: [href],
        },
      ],
      [{ length: recording.length, type: "replay_recording" }, recording],
    ],
  ];

  expect(sanitizeReplay(envelope)).toBe(true);
  expect(JSON.stringify(envelope)).not.toContain("private-fixture");
  expect(JSON.stringify(envelope)).toContain("375");
});
