import { after } from "next/server";

const errors = [
  "OG image: Failed to create ImageResponse with font",
  "OG image: Failed to create fallback ImageResponse",
  "OG image: Error generating image",
  "OG image: organization logo failed",
  "Submit: GitHub App token request failed",
  "Submit: GitHub issue creation failed",
] as const;

export const routes = [
  "POST /api/submit",
  "GET /api/reconcile",
  "POST /api/reconcile",
  "OPTIONS /api/reconcile",
] as const;

export type Route = (typeof routes)[number];

type ErrorEvent = (typeof errors)[number];

interface Telemetry {
  emit: (event: ErrorEvent | Route, status?: number) => void;
  flush: () => Promise<void>;
}

// Next can bundle instrumentation and route handlers separately.
declare global {
  var montessoriansTelemetry: Telemetry | undefined;
}

const write = (event: ErrorEvent | Route, status?: number) => {
  const telemetry = globalThis.montessoriansTelemetry;

  if (!telemetry) {
    if (status === undefined) {
      console.error(event);
    } else {
      console.info(event, status);
    }

    return;
  }

  telemetry.emit(event, status);

  const flush = async () => {
    await telemetry.flush().catch(() => console.error("Telemetry flush failed"));
  };

  try {
    after(flush);
  } catch {
    // Static image generation can run outside a request.
    void flush();
  }
};

export const log = {
  error(event: ErrorEvent) {
    if (errors.includes(event)) {
      write(event);
    }
  },
  response(route: Route, status: number) {
    if (routes.includes(route) && Number.isInteger(status) && status >= 100 && status <= 599) {
      write(route, status);
    }
  },
};
