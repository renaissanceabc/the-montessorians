/*
 * This file configures the initialization of Sentry for edge runtime.
 * The config you add here will be used whenever a page or API route is loaded in an edge runtime.
 * https://docs.sentry.io/platforms/javascript/guides/nextjs/
 */

import { init } from "@sentry/nextjs";

import { keys } from "./keys";
import { errorEvent } from "./sentry-event";

export const initializeSentry = (): ReturnType<typeof init> =>
  init({
    beforeSend: (event) => errorEvent(event),
    // Setting this option to true will print useful information to the console while you're setting up Sentry.
    debug: false,

    dsn: keys().NEXT_PUBLIC_SENTRY_DSN,

    enableLogs: false,
  });
