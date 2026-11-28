// The Aniyomi extension host runs in a second process (com.seanime.app.native:aniyomi, AniyomiHostService). Android
// creates MainApplication there too; this plugin returns from onCreate and onConfigurationChanged right after the super
// call in that process, so it starts no React Native, no SoLoader and no Expo lifecycle listeners.
// app.config.js adds the plugin only for a variant with "aniyomi": true (Aniyomi plan 10.1 d / 10.3).
const { withMainApplication } = require('expo/config-plugins');

const MARK = '// with-aniyomi-process';

const IS_HOST_PROCESS = [
  `  ${MARK}: the extension host process skips React Native and Expo`,
  '  private fun isAniyomiProcess(): Boolean {',
  '    val name = if (Build.VERSION.SDK_INT >= 28) Application.getProcessName()',
  "      else runCatching { java.io.File(\"/proc/self/cmdline\").readText().trim('\\u0000', ' ') }.getOrDefault(\"\")",
  '    return name.endsWith(":aniyomi")',
  '  }',
  '',
].join('\n');

const CLASS = /class MainApplication\s*:\s*Application\(\)[^{]*\{\n/;
const ON_CREATE = /(override fun onCreate\(\)\s*\{\s*\n(\s*)super\.onCreate\(\)[ \t]*\n)/;
const ON_CONFIGURATION_CHANGED = /(override fun onConfigurationChanged\(newConfig: Configuration\)\s*\{\s*\n(\s*)super\.onConfigurationChanged\(newConfig\)[ \t]*\n)/;

function addAniyomiProcessGuard(src) {
  if (src.includes(MARK)) return src;
  if (!CLASS.test(src) || !ON_CREATE.test(src) || !ON_CONFIGURATION_CHANGED.test(src)) {
    throw new Error(
      'with-aniyomi-process: unexpected MainApplication.kt (no Application class, onCreate with super.onCreate() first, or onConfigurationChanged)',
    );
  }
  let out = src
    .replace(CLASS, (m) => `${m}${IS_HOST_PROCESS}\n`)
    .replace(ON_CREATE, (_m, head, indent) => `${head}${indent}if (isAniyomiProcess()) return ${MARK}\n`)
    .replace(ON_CONFIGURATION_CHANGED, (_m, head, indent) => `${head}${indent}if (isAniyomiProcess()) return ${MARK}\n`);
  const imports = ['android.app.Application', 'android.os.Build'].filter((name) => !new RegExp(`^import ${name.replace(/\./g, '\\.')}$`, 'm').test(out));
  if (imports.length > 0) {
    out = out.replace(/^(package [^\n]+\n)/, (m) => `${m}${imports.map((name) => `import ${name} ${MARK}\n`).join('')}`);
  }
  return out;
}

module.exports = function withAniyomiProcess(config) {
  return withMainApplication(config, (mod) => {
    if (mod.modResults.language !== 'kt') throw new Error('with-aniyomi-process: MainApplication must be Kotlin');
    mod.modResults.contents = addAniyomiProcessGuard(mod.modResults.contents);
    return mod;
  });
};
module.exports.addAniyomiProcessGuard = addAniyomiProcessGuard;
