import { isSpanContextValid, trace } from "@opentelemetry/api";
import { init } from "@sentry/nextjs";

import { keys } from "./keys";

export const initializeSentry = (axiom: boolean): ReturnType<typeof init> =>
  init({
    beforeSend(event) {
      const active = trace.getActiveSpan()?.spanContext();
      const traceId =
        active && isSpanContextValid(active) ? active.traceId : event.contexts?.trace?.trace_id;
      if (traceId) {
        event.tags = { ...event.tags, trace_id: traceId };
      }
      return event;
    },
    dsn: keys().NEXT_PUBLIC_SENTRY_DSN,
    enableLogs: false,
    skipOpenTelemetrySetup: axiom,
  });
