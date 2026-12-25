const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');
const { current, variants } = require('./app-variants.json');

const config = getDefaultConfig(__dirname);

// Anime4K's mpv shaders (assets/shaders/anime4k) are bundled as assets; the player hands their paths to mpv
// (src/features/player/logic/player-anime4k-files.ts).
config.resolver.assetExts.push('glsl');

// Developer checks that only the test and scratch apps run: the release bundle (app-variants.json "release", set by
// scripts/build-android.ps1 -Release in its staged copy) gets an empty module in their place.
const DEVELOPER_ONLY = new Set([path.join(__dirname, 'src', 'lib', 'account', 'account-sodium-selftest.ts')]);
// The extension host gate (Aniyomi plan 10.3): a variant without "aniyomi": true gets src/aniyomi/absent.ts wherever
// src/aniyomi/index.ts would be bundled, so no host code reaches its bundle.
const hostIncluded = variants[current]?.aniyomi === true;
const HOST_ENTRY = path.join(__dirname, 'src', 'aniyomi', 'index.ts');
const HOST_ABSENT = path.join(__dirname, 'src', 'aniyomi', 'absent.ts');
if (current === 'release' || !hostIncluded) {
  const base = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    const resolved = (base ?? context.resolveRequest)(context, moduleName, platform);
    if (resolved.type !== 'sourceFile') return resolved;
    const file = path.normalize(resolved.filePath);
    if (!hostIncluded && file === HOST_ENTRY) return { type: 'sourceFile', filePath: HOST_ABSENT };
    return current === 'release' && DEVELOPER_ONLY.has(file) ? { type: 'empty' } : resolved;
  };
}

// withUniwindConfig must stay the outermost wrapper.
module.exports = withUniwindConfig(config, {
  cssEntryFile: './src/global.css',
  dtsFile: './src/uniwind-types.d.ts',
});
