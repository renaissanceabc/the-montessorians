export const register = async () => {
  const sentry = Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN);

  if (process.env.NEXT_RUNTIME === "nodejs") {
    const axiom =
      ["preview", "staging", "production"].includes(process.env.APP_ENV ?? "") &&
      Boolean(process.env.AXIOM_TOKEN);

    if (axiom) {
      const { registerTelemetry } = await import("./telemetry");
      registerTelemetry();
    }

    if (sentry) {
      const { initializeSentry } = await import("./server");
      initializeSentry(axiom);
    }
  }

  if (sentry && process.env.NEXT_RUNTIME === "edge") {
    const { initializeSentry } = await import("./edge");
    initializeSentry();
  }
};
