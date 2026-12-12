const { getDefaultConfig } = require('@expo/metro-config');

const config = getDefaultConfig(__dirname);

config.transformer.babelTransformerPath = require.resolve('react-native-svg-transformer');
config.resolver.assetExts = config.resolver.assetExts.filter(ext => ext !== 'svg');
config.resolver.sourceExts.push('svg');
config.resolver.assetExts.push('wasm');

// Which backend gets baked into the bundle (services/env.ts) is inlined when
// files are transformed, and Metro's cache doesn't notice the variable
// changing: a beta bundle made after a production one came out pointing at
// production. Keying the cache on it keeps beta and production apart.
config.cacheVersion = `app-env:${process.env.EXPO_PUBLIC_APP_ENV === 'production' ? 'production' : 'beta'}`;

module.exports = config;