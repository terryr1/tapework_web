/**
 * app.json plus what differs between beta and production builds.
 *
 * EXPO_PUBLIC_APP_ENV is set per build profile in eas.json, and by the
 * update scripts in package.json. The JavaScript reads it too
 * (services/env.ts), so a bundle and the build it runs in always agree.
 */
module.exports = ({ config }) => {
    const env = process.env.EXPO_PUBLIC_APP_ENV === 'production' ? 'production' : 'beta';
    // Links to shared tapes (<site>/t/<tape>) open in the app. The site's
    // hosting/public/.well-known/apple-app-site-association (tapework_service)
    // is what says this app may open them. tapework.io is listed ahead of
    // owning it, so it works without a new build once it's ours and serving
    // that file.
    const linkDomains = env === 'production'
        ? ['applinks:tapework-prod.web.app', 'applinks:tapework.io']
        : ['applinks:tapework-4d285.web.app'];
    if (env === 'beta') {
        return { ...config, ios: { ...config.ios, associatedDomains: linkDomains } };
    }
    return {
        ...config,
        ios: {
            ...config.ios,
            // The production Firebase project's iOS app (crash reports go there)
            googleServicesFile: './GoogleService-Info.production.plist',
            associatedDomains: linkDomains,
        },
    };
};
