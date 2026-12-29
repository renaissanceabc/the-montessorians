import type { makeFetchTransport } from "@sentry/nextjs";

export type Envelope = Parameters<ReturnType<typeof makeFetchTransport>["send"]>[0];

// Replay captures the initial URL in both the event and the rrweb snapshot.
// DOM text masking and beforeAddRecordingEvent do not cover either location.
export const sanitizeReplay = (envelope: Envelope) => {
  for (const item of envelope[1]) {
    const [header, payload] = item;

    if (header.type === "replay_event") {
      Object.assign(payload, { breadcrumbs: [], request: undefined, urls: [], user: undefined });
    }

    if (header.type === "replay_recording") {
      // Fail closed if the SDK starts compressing recordings before transport.
      // oxlint-disable-next-line anti-slop/no-runtime-typeof -- only the uncompressed string encoding can be parsed below.
      if (typeof payload !== "string") {
        return false;
      }

      const line = payload.indexOf("\n");

      if (line === -1) {
        return false;
      }

      try {
        const events = JSON.parse(payload.slice(line + 1), (key, value) => {
          if (key === "href" || key === "url" || key === "referrer") {
            return "";
          }

          return value;
        });

        const recording = payload.slice(0, line + 1) + JSON.stringify(events);
        item[1] = recording;
        header.length = new TextEncoder().encode(recording).length;
      } catch {
        return false;
      }
    }
  }

  return true;
};
