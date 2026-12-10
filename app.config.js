/**
 * app.json plus what differs between beta and production builds.
 *
 * EXPO_PUBLIC_APP_ENV is set per build profile in eas.json, and by the
 * update scripts in package.json. The JavaScript reads it too
 * (services/env.ts), so a bundle and the build it runs in always agree.
 */
module.exports = ({ config }) => {
    const env = process.env.EXPO_PUBLIC_APP_ENV === 'production' ? 'production' : 'beta';
    if (env === 'beta') return config;
    return {
        ...config,
        ios: {
            ...config.ios,
            // The production Firebase project's iOS app (crash reports go there)
            googleServicesFile: './GoogleService-Info.production.plist',
        },
    };
};
