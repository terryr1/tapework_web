// Sentry's version of Expo's default config: adds debug IDs to bundles so
// crash reports show the original source lines (see services/sentry.ts)
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

const config = getSentryExpoConfig(__dirname);

config.transformer.babelTransformerPath = require.resolve('react-native-svg-transformer');
config.resolver.assetExts = config.resolver.assetExts.filter(ext => ext !== 'svg');
config.resolver.sourceExts.push('svg');
config.resolver.assetExts.push('wasm');

module.exports = config;
