// A failure inside a network request never ends the app. OkHttp 4 (RealCall.AsyncCall.run) treats only IOException as a
// normal failure: any other exception is reported to the caller as "canceled due to ..." and then thrown again on the
// Dispatcher thread, where nothing catches it and Android ends the process (Lauf D4, "Add" in the marketplace tour).
// Every OkHttp client of the app comes from React Native's OkHttpClientProvider.createClient(): JS fetch, expo/fetch
// (ExpoFetchModule) and expo-image (ExpoImageOkHttpClientGlideModule). The factory set here builds that client on React
// Native's own builder (cookie jar, no timeouts, http cache, as without a factory) and adds one application interceptor
// that turns a RuntimeException into an IOException. As an application interceptor it wraps the BridgeInterceptor, where
// OkHttp sets the Host header. createClientBuilder(context) does not call the factory, so there is no loop.
const { withMainApplication } = require('expo/config-plugins');

const MARK = '// with-safe-network';
const IMPORTS = [
  'com.facebook.react.modules.network.OkHttpClientFactory',
  'com.facebook.react.modules.network.OkHttpClientProvider',
  'okhttp3.Interceptor',
  'okhttp3.OkHttpClient',
  'java.io.IOException',
];

function addSafeNetwork(src) {
  if (src.includes(MARK)) return src;
  if (!/^[ \t]*super\.onCreate\(\)[ \t]*\r?\n/m.test(src) || !/class MainApplication\s*:/.test(src)) {
    throw new Error('with-safe-network: unexpected MainApplication.kt (no MainApplication class or super.onCreate())');
  }
  const imports = IMPORTS.filter((name) => !new RegExp(`^import ${name.replace(/\./g, '\\.')}\\s*$`, 'm').test(src))
    .map((name) => `import ${name}\n`)
    .join('');
  return src.replace(/^(package [^\n]+\n)/, `$1${imports}`).replace(
    /^([ \t]*)super\.onCreate\(\)[ \t]*\r?\n/m,
    (m, indent) =>
      m +
      `${indent}${MARK}: a RuntimeException inside a request arrives as a network error instead of ending the app\n` +
      `${indent}OkHttpClientProvider.setOkHttpClientFactory(object : OkHttpClientFactory {\n` +
      `${indent}  override fun createNewNetworkModuleClient(): OkHttpClient =\n` +
      `${indent}    OkHttpClientProvider.createClientBuilder(this@MainApplication)\n` +
      `${indent}      .addInterceptor(Interceptor { chain ->\n` +
      `${indent}        try {\n` +
      `${indent}          chain.proceed(chain.request())\n` +
      `${indent}        } catch (e: IOException) {\n` +
      `${indent}          throw e\n` +
      `${indent}        } catch (e: RuntimeException) {\n` +
      `${indent}          throw IOException("request failed: \${e.message}", e)\n` +
      `${indent}        }\n` +
      `${indent}      })\n` +
      `${indent}      .build()\n` +
      `${indent}})\n`,
  );
}

module.exports = function withSafeNetwork(config) {
  return withMainApplication(config, (mod) => {
    if (mod.modResults.language !== 'kt') throw new Error('with-safe-network: MainApplication must be Kotlin');
    mod.modResults.contents = addSafeNetwork(mod.modResults.contents);
    return mod;
  });
};
module.exports.addSafeNetwork = addSafeNetwork;
