import { expect, it, spyOn } from "bun:test";

import { SpanStatusCode, trace } from "@opentelemetry/api";
import { InMemoryLogRecordExporter, LoggerProvider } from "@opentelemetry/sdk-logs";
import { BatchSpanProcessor, InMemorySpanExporter } from "@opentelemetry/sdk-trace-base";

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

/** Starts one flush, then logs from three more requests while its export is still running. */
const overlap = async () => {
  const logs = new InMemoryLogRecordExporter();
  const send = logs.export.bind(logs);
  const started = Promise.withResolvers<undefined>();

  spyOn(logs, "export").mockImplementation((records, done) => {
    started.resolve(undefined);
    setTimeout(() => send(records, done), 20);
  });

  using flushes = spyOn(LoggerProvider.prototype, "forceFlush");
  globalThis.montessoriansTelemetry = undefined;
  registerTelemetry(new InMemorySpanExporter(), logs);

  // How many logs were out when this request's flush settled, and whether it failed.
  const request = async (status: number) => {
    telemetry()?.emit("GET /api/reconcile", status);
    let failed = false;

    try {
      await telemetry()?.flush();
    } catch {
      failed = true;
    }

    return { failed, sent: logs.getFinishedLogRecords().length };
  };

  const first = request(200);
  await started.promise;
  const waiting = await Promise.all([request(201), request(202), request(203)]);

  return { first: await first, flushes: flushes.mock.calls.length, waiting };
};

it("sends a waiting request's log before its flush resolves, in one shared flush", async () => {
  const result = await overlap();
  expect(result.first).toEqual({ failed: false, sent: 1 });
  const waited = { failed: false, sent: 4 };
  expect(result.waiting).toEqual([waited, waited, waited]);
  expect(result.flushes).toBe(2);
});

it("still waits for the logs when the trace export fails", async () => {
  using traces = spyOn(BatchSpanProcessor.prototype, "forceFlush");
  traces.mockRejectedValue(new Error("trace export failed"));
  const result = await overlap();
  expect(result.first).toEqual({ failed: true, sent: 1 });
  const waited = { failed: true, sent: 4 };
  expect(result.waiting).toEqual([waited, waited, waited]);
});
