import { NativeModules } from 'react-native';

/**
 * Crash and error reporting (Firebase Crashlytics, free).
 *
 * Native crashes and uncaught JavaScript errors are recorded automatically
 * by Crashlytics in release builds; reports show up in the Firebase console
 * (Crashlytics) the next time the app is opened. `reportError` records
 * errors the app catches itself (a failed upload, etc.), and each report
 * carries the signed-in user's Firebase uid (no name or email).
 *
 * Builds made before Crashlytics was added don't have its native module, so
 * everything here quietly does nothing on them instead of crashing.
 */

type Crashlytics = typeof import('@react-native-firebase/crashlytics');

// Only load Crashlytics when its native module is in this build
const crashlytics: Crashlytics | null = (() => {
    if (!NativeModules.RNFBAppModule) return null;
    try {
        return require('@react-native-firebase/crashlytics');
    } catch {
        return null;
    }
})();

const instance = () => (crashlytics ? crashlytics.getCrashlytics() : null);

/** Tag reports with the signed-in user's id (or clear it on sign-out) */
export const setCrashUser = (uid: string | null) => {
    const c = instance();
    if (!c || !crashlytics) return;
    crashlytics.setUserId(c, uid ?? '').catch(() => { });
};

/** Report an error the app caught and handled (a failed upload, etc.) */
export const reportError = (error: unknown, context?: Record<string, unknown>) => {
    const c = instance();
    if (!c || !crashlytics) return;
    if (context) {
        crashlytics.setAttributes(c, Object.fromEntries(
            Object.entries(context).map(([k, v]) => [k, String(v).slice(0, 100)]),
        )).catch(() => { });
    }
    const err = error instanceof Error ? error : new Error(String(error));
    crashlytics.recordError(c, err, typeof context?.where === 'string' ? context.where : undefined);
};
