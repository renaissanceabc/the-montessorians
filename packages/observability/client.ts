/*
 * This file configures the initialization of Sentry on the client.
 * The config you add here will be used whenever a users loads a page in their browser.
 * https://docs.sentry.io/platforms/javascript/guides/nextjs/
 */

import { init, replayIntegration } from "@sentry/nextjs";

import { keys } from "./keys";
import { errorEvent } from "./sentry-event";

export const initializeSentry = (): ReturnType<typeof init> =>
  init({
    beforeSend: (event) => errorEvent(event),
    // Setting this option to true will print useful information to the console while you're setting up Sentry.
    debug: false,

    dsn: keys().NEXT_PUBLIC_SENTRY_DSN,
    enableLogs: false,

    // You can remove this option if you're not planning to use the Sentry Session Replay feature:
    integrations: [
      replayIntegration({
        blockAllMedia: true,
        // Additional Replay configuration goes in here, for example:
        maskAllText: true,
      }),
    ],

    replaysOnErrorSampleRate: 1,

    /*
     * This sets the sample rate to be 10%. You may want this to be 100% while
     * in development and sample at a lower rate in production
     */
    replaysSessionSampleRate: 0.1,
  });
