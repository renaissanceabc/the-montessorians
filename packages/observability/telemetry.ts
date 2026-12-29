import { context } from "@opentelemetry/api";
import { SeverityNumber } from "@opentelemetry/api-logs";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { detectResources, envDetector } from "@opentelemetry/resources";
import { BatchLogRecordProcessor, LoggerProvider } from "@opentelemetry/sdk-logs";
import type { LogRecordExporter } from "@opentelemetry/sdk-logs";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace-base";
import type { ReadableSpan, SpanExporter } from "@opentelemetry/sdk-trace-base";
import { registerOTel } from "@vercel/otel";

import { routes } from "./log";

// Next, fetch and third-party integrations can attach URLs, headers, exception
// events and arbitrary link attributes. Only forward our own fixed route spans.
class RouteProcessor extends BatchSpanProcessor {
  override onEnd(span: ReadableSpan) {
    const status = span.attributes["http.response.status_code"];

    if (
      span.instrumentationScope.name !== "montessorians.routes" ||
      !routes.some((route) => route === span.name) ||
      // oxlint-disable-next-line anti-slop/no-runtime-typeof -- SDK attributes are a union. Check the numeric type, integer and HTTP range before export.
      typeof status !== "number" ||
      !Number.isInteger(status) ||
      status < 100 ||
      status > 599
    ) {
      return;
    }

    const { traceId, spanId, traceFlags } = span.spanContext();
    super.onEnd({
      attributes: { "http.response.status_code": status },
      droppedAttributesCount: 0,
      droppedEventsCount: 0,
      droppedLinksCount: 0,
      duration: span.duration,
      endTime: span.endTime,
      ended: true,
      events: [],
      instrumentationScope: { name: "montessorians.routes" },
      kind: span.kind,
      links: [],
      name: span.name,
      resource: this.resource,
      spanContext: () => ({ spanId, traceFlags, traceId }),
      startTime: span.startTime,
      status: { code: span.status.code },
    });
  }

  readonly resource = detectResources({ detectors: [envDetector] });
}

export const registerTelemetry = (
  traces: SpanExporter = new OTLPTraceExporter(),
  logs: LogRecordExporter = new OTLPLogExporter()
) => {
  if (globalThis.montessoriansTelemetry) {
    return;
  }

  const spans = new RouteProcessor(traces);
  registerOTel({
    instrumentations: [],
    serviceName: process.env.OTEL_SERVICE_NAME,
    spanProcessors: [spans],
  });

  // A private provider keeps unrelated SDK log records out of the export.
  const provider = new LoggerProvider({
    processors: [new BatchLogRecordProcessor({ exporter: logs })],
    resource: spans.resource,
  });

  const logger = provider.getLogger("montessorians");
  // The log processor's forceFlush returns at once while another flush runs, so
  // only one runs at a time. Requests that arrive meanwhile share the next one,
  // which starts only after both exports settle, even when one of them fails.
  let running: Promise<unknown> = Promise.resolve();
  let next: Promise<void> | undefined;

  const exportAll = async () => {
    next = undefined;
    const results = await Promise.allSettled([provider.forceFlush(), spans.forceFlush()]);
    const failed = results.find((result) => result.status === "rejected");

    if (failed) {
      throw failed.reason;
    }
  };

  globalThis.montessoriansTelemetry = {
    emit(event, status) {
      logger.emit({
        attributes: status === undefined ? {} : { "http.response.status_code": status },
        body: event,
        context: context.active(),
        severityNumber:
          status === undefined || status >= 500 ? SeverityNumber.ERROR : SeverityNumber.INFO,
      });
    },
    async flush() {
      if (!next) {
        next = running.then(exportAll);
        running = next.catch(() => null);
      }

      await next;
    },
  };
};
