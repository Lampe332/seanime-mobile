// A failure inside a network request never ends the app. OkHttp 4 (RealCall.AsyncCall.run) treats only IOException as a
// normal failure: any other exception is reported to the caller as "canceled due to ..." and then thrown again on the
// Dispatcher thread, where nothing catches it and Android ends the process (Lauf D4, "Add" in the marketplace tour).
// Every OkHttp client of the app comes from React Native's OkHttpClientProvider.createClient(): JS fetch, expo/fetch
// (ExpoFetchModule) and expo-image (ExpoImageOkHttpClientGlideModule). The factory set here builds that client on React
// Native's own builder (cookie jar, no timeouts, http cache, as without a factory) and adds one application interceptor
// that turns a RuntimeException into an IOException. As an application interceptor it wraps the BridgeInterceptor, where
// OkHttp sets the Host header. createClientBuilder(context) does not call the factory, so there is no loop.
// The factory hands out one client, built lazily once per process: createClientBuilder(context) puts a new okhttp3.Cache
// on cacheDir/http-cache each time, and two Cache objects on one directory can corrupt it. Callers that add interceptors
// (NetworkingModule, ExpoFetchModule) derive their own client with newBuilder(), which leaves this one as it is.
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
  const classLine = /^([ \t]*)class MainApplication\s*:[^\n{]*\{[ \t]*\r?\n/m;
  if (!/^[ \t]*super\.onCreate\(\)[ \t]*\r?\n/m.test(src) || !classLine.test(src)) {
    throw new Error('with-safe-network: unexpected MainApplication.kt (no MainApplication class or super.onCreate())');
  }
  const imports = IMPORTS.filter((name) => !new RegExp(`^import ${name.replace(/\./g, '\\.')}\\s*$`, 'm').test(src))
    .map((name) => `import ${name}\n`)
    .join('');
  return src
    .replace(/^(package [^\n]+\n)/, `$1${imports}`)
    .replace(classLine, (m, classIndent) => {
      const i = `${classIndent}  `;
      return (
        m +
        `\n${i}${MARK}: the one OkHttp client of the app, so a single Cache object owns http-cache.\n` +
        `${i}// A RuntimeException inside a request arrives as a network error instead of ending the app.\n` +
        `${i}private val safeOkHttpClient: OkHttpClient by lazy {\n` +
        `${i}  OkHttpClientProvider.createClientBuilder(this@MainApplication)\n` +
        `${i}    .addInterceptor(Interceptor { chain ->\n` +
        `${i}      try {\n` +
        `${i}        chain.proceed(chain.request())\n` +
        `${i}      } catch (e: IOException) {\n` +
        `${i}        throw e\n` +
        `${i}      } catch (e: RuntimeException) {\n` +
        `${i}        throw IOException("request failed: \${e.message}", e)\n` +
        `${i}      }\n` +
        `${i}    })\n` +
        `${i}    .build()\n` +
        `${i}}\n`
      );
    })
    .replace(
      /^([ \t]*)super\.onCreate\(\)[ \t]*\r?\n/m,
      (m, indent) =>
        m +
        `${indent}// every OkHttpClientProvider.createClient() gets the same safeOkHttpClient\n` +
        `${indent}OkHttpClientProvider.setOkHttpClientFactory(object : OkHttpClientFactory {\n` +
        `${indent}  override fun createNewNetworkModuleClient(): OkHttpClient = safeOkHttpClient\n` +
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
