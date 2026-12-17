/**
 * Which backend this copy of the app talks to: beta or production. Same
 * code, different Firebase project and API gateway.
 *
 * Chosen when the JavaScript is bundled, from EXPO_PUBLIC_APP_ENV:
 * - EAS builds set it in eas.json (preview and testflight: beta, production:
 *   production)
 * - eas update needs it too, so use the scripts in package.json
 *   (npm run update:beta / update:production), which set it
 * Anything else, including local development, is beta.
 *
 * Nothing here is secret: these are public client settings (the Firebase
 * API key only identifies the project; access is checked on the server).
 */

export type AppEnv = 'beta' | 'production';

type EnvConfig = {
    // API gateway: every server call goes through it
    gatewayUrl: string;
    // The Firebase Hosting site shared tape links point at (<site>/t/<tape>);
    // matches WEB_ORIGIN on the server
    webOrigin: string;
    // Public storage for profile photos
    uploadsBucket: string;
    // Firebase web config (sign-in)
    firebase: {
        apiKey: string;
        authDomain: string;
        projectId: string;
        storageBucket: string;
        messagingSenderId: string;
        appId: string;
        measurementId?: string;
    };
    // Google sign-in's OAuth client (web client of the project)
    googleClientId: string;
};

const CONFIGS: Record<AppEnv, EnvConfig> = {
    beta: {
        gatewayUrl: 'https://tapework-6sddqqy7.uc.gateway.dev',
        webOrigin: 'https://tapework-4d285.web.app',
        uploadsBucket: 'tapework-uploads',
        firebase: {
            apiKey: 'AIzaSyCfWQUB3u5odTNKu-s3pqzXI9yMn5l-i3k',
            authDomain: 'tapework-4d285.firebaseapp.com',
            projectId: 'tapework-4d285',
            storageBucket: 'tapework-4d285.firebasestorage.app',
            messagingSenderId: '531944033263',
            appId: '1:531944033263:web:e5f2ad770eebc5ae9cc41a',
            measurementId: 'G-0YSCCMLRJL',
        },
        googleClientId: '531944033263-eahkorh3di7ibgk7voro4433m8b52tb1.apps.googleusercontent.com',
    },
    // Made with tapework_service/infra (Terraform)
    production: {
        gatewayUrl: 'https://tapework-gateway-a9gwmcj.uc.gateway.dev',
        webOrigin: 'https://tapework-prod.web.app',
        uploadsBucket: 'tapework-prod-uploads',
        firebase: {
            apiKey: 'AIzaSyDgn6RtD_0iPZP8D54CVQtKNcf5m4lCrZw',
            authDomain: 'tapework-prod.firebaseapp.com',
            projectId: 'tapework-prod',
            storageBucket: 'tapework-prod.firebasestorage.app',
            messagingSenderId: '22340414755',
            appId: '1:22340414755:web:1b81030653e13e4fa87096',
        },
        // The iOS OAuth client (CLIENT_ID in GoogleService-Info.production.plist).
        // Only exists once Google sign-in is turned on for the project.
        googleClientId: '22340414755-pufhagit6cgr6o09f4d53f3l74i6mijv.apps.googleusercontent.com',
    },
};

export const APP_ENV: AppEnv = process.env.EXPO_PUBLIC_APP_ENV === 'production' ? 'production' : 'beta';

const config = CONFIGS[APP_ENV];
if (APP_ENV === 'production' && (!config.firebase.apiKey || !config.googleClientId)) {
    // A production bundle made before the project was set up would talk to
    // nothing; fail loudly instead
    throw new Error('Production config is not filled in yet (services/env.ts)');
}

// Appeals, help, and App Store Connect's support contact
export const SUPPORT_EMAIL = 'tapeworkdev@gmail.com';

export const GATEWAY_URL = config.gatewayUrl;
export const WEB_ORIGIN = config.webOrigin;
export const UPLOADS_BUCKET = config.uploadsBucket;
export const FIREBASE_CONFIG = config.firebase;
export const GOOGLE_CLIENT_ID = config.googleClientId;

/** A server route through the gateway, e.g. api('/get-user') */
export const api = (path: string) => `${GATEWAY_URL}${path.startsWith('/') ? path : `/${path}`}`;
