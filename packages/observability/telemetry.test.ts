import { expect, it } from "bun:test";

import { SpanStatusCode, trace } from "@opentelemetry/api";
import { InMemoryLogRecordExporter } from "@opentelemetry/sdk-logs";
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace-base";

import { log } from "./log";
import { withRouteSpan } from "./route";
import { registerTelemetry } from "./telemetry";

const telemetry = () => globalThis.montessoriansTelemetry;

it("exports only correlated route results, even when instrumentation records sensitive content", async () => {
  const traces = new InMemorySpanExporter();
  const logs = new InMemoryLogRecordExporter();
  registerTelemetry(traces, logs);
  const first = globalThis.montessoriansTelemetry;
  registerTelemetry(new InMemorySpanExporter(), new InMemoryLogRecordExporter());
  expect(globalThis.montessoriansTelemetry).toBe(first);
  const sensitive = "private-fixture";

  const handler = withRouteSpan("POST /api/submit", () => {
    const span = trace.getActiveSpan();
    span?.setAttribute("url.full", sensitive);
    span?.recordException(new Error(sensitive));
    span?.setStatus({ code: SpanStatusCode.ERROR, message: sensitive });
    trace.getTracer("next").startSpan(sensitive).end();
    // @ts-expect-error Exercise the runtime guard for untyped callers.
    log.error(sensitive);

    return new Response(sensitive, { status: 502 });
  });

  const response = await handler();
  expect(response.status).toBe(502);
  await globalThis.montessoriansTelemetry?.flush();
  const spans = traces.getFinishedSpans();
  const records = logs.getFinishedLogRecords();
  expect(spans).toHaveLength(1);
  expect(records).toHaveLength(1);
  expect(spans[0]?.events).toEqual([]);
  expect(spans[0]?.attributes).toEqual({ "http.response.status_code": 502 });
  expect(spans[0]?.status).toEqual({ code: SpanStatusCode.ERROR });
  expect(records[0]?.body).toBe("POST /api/submit");
  expect(records[0]?.spanContext?.traceId).toBe(spans[0]?.spanContext().traceId);
  expect(JSON.stringify([spans, records])).not.toContain(sensitive);
});

it("sends every log before its flush resolves when requests overlap", async () => {
  class SlowExporter extends InMemoryLogRecordExporter {
    override export(...[records, done]: Parameters<InMemoryLogRecordExporter["export"]>) {
      setTimeout(() => super.export(records, done), 20);
    }
  }

  const logs = new SlowExporter();
  globalThis.montessoriansTelemetry = undefined;
  registerTelemetry(new InMemorySpanExporter(), logs);

  telemetry()?.emit("GET /api/reconcile", 200);
  const first = telemetry()?.flush();
  telemetry()?.emit("POST /api/reconcile", 201);
  await Promise.all([first, telemetry()?.flush()]);

  expect(logs.getFinishedLogRecords().map((record) => record.body)).toEqual([
    "GET /api/reconcile",
    "POST /api/reconcile",
  ]);
});
