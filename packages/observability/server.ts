import { isSpanContextValid, trace } from "@opentelemetry/api";
import { init } from "@sentry/nextjs";

import { keys } from "./keys";
import { errorEvent } from "./sentry-event";

export const initializeSentry = (axiom: boolean): ReturnType<typeof init> =>
  init({
    beforeSend(event) {
      const active = trace.getActiveSpan()?.spanContext();

      return errorEvent(event, active && isSpanContextValid(active) ? active.traceId : undefined);
    },
    dsn: keys().NEXT_PUBLIC_SENTRY_DSN,
    enableLogs: false,
    skipOpenTelemetrySetup: axiom,
  });
