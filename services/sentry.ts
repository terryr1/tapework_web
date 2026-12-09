import * as Sentry from '@sentry/react-native';
import * as Updates from 'expo-updates';

/**
 * Crash and error reporting (Sentry).
 *
 * Reports JavaScript errors and native crashes from testers' phones, with
 * which build, update and user (Firebase uid only, no email or name) they
 * came from.
 *
 * Off until EXPO_PUBLIC_SENTRY_DSN is set (eas.json build env). The DSN
 * only says where to send reports, so it's fine in the app; the upload
 * token for readable stack traces (SENTRY_AUTH_TOKEN) is a secret and lives
 * in EAS's secret environment variables, never in git.
 */

const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN ?? '';

export const sentryEnabled = DSN.length > 0;

if (sentryEnabled) {
    Sentry.init({
        dsn: DSN,
        // preview = your phone, beta = TestFlight, production = the App Store
        environment: Updates.channel || (__DEV__ ? 'development' : 'unknown'),
        // Which over-the-air update was running, to match a crash to the code
        dist: Updates.updateId ?? undefined,
        // Errors only for now: no performance tracing or session replays
        tracesSampleRate: 0,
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
