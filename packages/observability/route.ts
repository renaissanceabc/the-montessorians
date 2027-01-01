import { SpanStatusCode, trace } from "@opentelemetry/api";

import { log } from "./log";
import type { Route } from "./log";

export const withRouteSpan =
  <Args extends [] | [Request]>(
    route: Route,
    handler: (...args: Args) => Response | Promise<Response>
  ) =>
  (...args: Args) =>
    trace.getTracer("montessorians.routes").startActiveSpan(route, async (span) => {
      let status = 500;

      try {
        const response = await handler(...args);
        ({ status } = response);

        return response;
      } finally {
        span.setAttribute("http.response.status_code", status);

        if (status >= 500) {
          span.setStatus({ code: SpanStatusCode.ERROR });
        }

        span.end();
        log.response(route, status);
      }
    });
