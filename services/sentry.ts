import * as Sentry from '@sentry/react-native';
import * as Updates from 'expo-updates';

/**
 * Crash and error reporting (Sentry).
 *
 * Reports JavaScript errors and native crashes from testers' phones, with
 * which build, update and user (Firebase uid only, no email or name) they
 * came from.
 *
 * Reports go to the tapework-app project in the "tapework" Sentry
 * organization. The DSN only says where to send reports, so it's fine in
 * the app; the upload token for readable stack traces (SENTRY_AUTH_TOKEN)
 * is a secret and lives in EAS's sensitive environment variables, never in
 * git. Off in development (Metro), on in builds.
 */

// The tapework-app project in Sentry. Overridable per build with
// EXPO_PUBLIC_SENTRY_DSN (e.g. a separate project for production).
const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN
    || 'https://d98e94ab91d8a7fb49ad071e81b33086@o4512569860292608.ingest.us.sentry.io/4512569874317312';

export const sentryEnabled = DSN.length > 0;

if (sentryEnabled) {
    Sentry.init({
        dsn: DSN,
        // preview = your phone, beta = TestFlight, production = the App Store
        environment: Updates.channel || (__DEV__ ? 'development' : 'unknown'),
        // Which over-the-air update was running, to match a crash to the code
        dist: Updates.updateId ?? undefined,
        // Performance traces for 1 in 10 sessions (screen loads, network
        // calls), plus Sentry logs. No session replays (screen recordings).
        tracesSampleRate: 0.1,
        enableLogs: true,
        sendDefaultPii: false,
        enabled: !__DEV__,
    });
}

/** Tag reports with the signed-in user's id (or clear it on sign-out) */
export const setSentryUser = (uid: string | null) => {
    if (!sentryEnabled) return;
    Sentry.setUser(uid ? { id: uid } : null);
};

/** Report an error the app caught and handled (a failed upload, etc.) */
export const reportError = (error: unknown, context?: Record<string, unknown>) => {
    if (!sentryEnabled) return;
    Sentry.captureException(error, context ? { extra: context } : undefined);
};

/** Wraps the root component so render crashes are reported */
export const wrapRoot = (component: React.ComponentType<Record<string, unknown>>) =>
    sentryEnabled ? Sentry.wrap(component) : component;
