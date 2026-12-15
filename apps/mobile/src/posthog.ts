import PostHog from "posthog-react-native";

// Read optionally: EXPO_PUBLIC_* values are inlined at build time. Never build
// the client with a placeholder token when the token is unset.
const token = process.env.EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim() || undefined;
const host = process.env.EXPO_PUBLIC_POSTHOG_HOST?.trim() || "https://us.i.posthog.com";

if (!token && __DEV__) {
  console.error(
    "EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN is configured",
  );
}

/**
 * The one PostHog client for the app; null when the project token is unset.
 * Call sites import it (`import { posthog } from "./posthog"`) and use `posthog?.…`.
 *
 * @see https://posthog.com/docs/libraries/react-native
 */
export const posthog: PostHog | null = token
  ? new PostHog(token, {
      host,
      captureAppLifecycleEvents: true,
      // Log capture: only explicit `posthog.logger.*` calls are exported; the
      // app's own console output is not routed here.
      logs: {
        serviceName: "attention-span-mobile",
        environment: __DEV__ ? "development" : "production",
      },
      // Global error tracking: uncaught JS errors, unhandled promise rejections
      // and console errors/warnings are sent to PostHog as $exception events.
      errorTracking: {
        autocapture: {
          uncaughtExceptions: true,
          unhandledRejections: true,
          console: ["error", "warn"],
        },
      },
    })
  : null;

if (posthog && __DEV__) {
  posthog.debug(true);
}
