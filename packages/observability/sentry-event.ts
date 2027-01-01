import type { ErrorEvent } from "@sentry/nextjs";

const id = /^[a-f0-9]{32}$/u;

const errorTypes = new Set([
  "Error",
  "TypeError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "URIError",
  "AggregateError",
]);

// Preserve code locations for grouping without sending request data, arbitrary
// messages, breadcrumbs, frame locals, URLs or application-supplied context.
export const errorEvent = (event: ErrorEvent, activeTraceId?: string): ErrorEvent => {
  const traceId = activeTraceId ?? event.contexts?.trace?.trace_id;
  const replayId = event.tags?.replayId;
  const tags: NonNullable<ErrorEvent["tags"]> = {};

  if (replayId && id.test(String(replayId))) {
    tags.replayId = String(replayId);
  }

  if (traceId && id.test(traceId)) {
    tags.trace_id = traceId;
  }

  return {
    environment: event.environment,
    event_id: event.event_id,
    exception: {
      values: event.exception?.values?.map(({ stacktrace, type }) => ({
        stacktrace: {
          frames: stacktrace?.frames?.map(({ colno, filename, in_app, lineno }) => ({
            colno,
            filename: filename
              ?.split(/[?#]/u)[0]
              ?.match(/(?:^|\/)(?<file>(?:app|route|page|[a-f0-9]{8,64})\.m?js)$/u)?.groups?.file,
            in_app,
            lineno,
          })),
        },
        type: type && errorTypes.has(type) ? type : "Error",
        value: "Application error",
      })),
    },
    level: event.level,
    message: "Application error",
    platform: event.platform,
    release: event.release,
    tags,
    timestamp: event.timestamp,
    type: undefined,
  };
};
