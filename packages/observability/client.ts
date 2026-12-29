import { init, makeFetchTransport, replayIntegration } from "@sentry/nextjs";

import { keys } from "./keys";
import type { Envelope } from "./replay";
import { sanitizeReplay } from "./replay";
import { errorEvent } from "./sentry-event";

export const initializeSentry = (): ReturnType<typeof init> =>
  init({
    beforeSend: (event) => errorEvent(event),
    dsn: keys().NEXT_PUBLIC_SENTRY_DSN,
    enableLogs: false,
    integrations: [
      replayIntegration({
        // Custom records include navigation, console and network details.
        beforeAddRecordingEvent: () => null,
        blockAllMedia: true,
        maskAllInputs: true,
        maskAllText: true,
        networkCaptureBodies: false,
        useCompression: false,
      }),
    ],
    replaysOnErrorSampleRate: 1,
    replaysSessionSampleRate: 0.1,
    transport(options: Parameters<typeof makeFetchTransport>[0]) {
      const transport = makeFetchTransport(options);

      return {
        ...transport,
        send(envelope: Envelope) {
          return sanitizeReplay(envelope) ? transport.send(envelope) : Promise.resolve({});
        },
      };
    },
  });
