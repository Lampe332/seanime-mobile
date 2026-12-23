# APK extensions: build and test

This page is for people who build the app themselves. To build it at all, start with [BUILD.md](BUILD.md). Paths are relative to the repository root.

## Build with and without APK extensions

The app can load Aniyomi-style APK extensions through a host module (`native/modules/core-aniyomi`). It is optional.

```
powershell.exe -NoProfile -ExecutionPolicy Bypass -File native/scripts/build-android.ps1 -ToolchainRoot '<tools>'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File native/scripts/build-android.ps1 -ToolchainRoot '<tools>' -WithoutAniyomi
```

- Each variant in `native/app-variants.json` has an `aniyomi` key. The host is built in only when it is `true` and you did not pass `-WithoutAniyomi`. A variant without the key is always built without it.
- A build without the host is named `...-noaniyomi.apk`.
- The build script runs `native/scripts/check-aniyomi-apk.ps1` on every APK and fails if the result does not match.

## Check an APK

```
powershell.exe -NoProfile -File native/scripts/check-aniyomi-apk.ps1 -Apk <file.apk> -Expect present -BuildTools <build-tools dir>
powershell.exe -NoProfile -File native/scripts/check-aniyomi-apk.ps1 -Apk <file.apk> -Expect absent
```

- `-Expect absent` prints `PASS absent` when the APK has no host asset, no `libquickjs.so` and no "aniyomi" or "tachiyomi" text anywhere in it.
- `-Expect present` prints `PASS present jar=<MB> so=<KB>` when the host jar, the native libraries and the `:aniyomi` service are all there. It needs `-BuildTools`.
- Exit code 0 means pass, 1 means at least one finding.

## Host build

The host is its own Gradle project in `native/modules/core-aniyomi/host`, separate from the app build. Run these tasks there:

- `testDebugUnitTest` runs the unit tests.
- `packageHostJar` packs the host into `assets/aniyomi-host.jar`.

## Test server and test extensions

For testing without a real source:

- `native/modules/core-aniyomi/test-server/server.mjs` is a small Node server on port 8790 (`TEST_SERVER_PORT` changes it). The emulator reaches it at `http://10.0.2.2:8790`. Start it with `node native/modules/core-aniyomi/test-server/server.mjs`.
- `native/modules/core-aniyomi/test-extension` is the anime test extension. `testExtensionApk` builds it. `-PtestVariant=v2` is an update with the same key, `-PtestVariant=otherkey` is signed with another key.
- `native/modules/core-aniyomi/test-extension-manga` is the manga one. `testExtensionMangaApk` builds it. `-PtestVariant=old` uses a too old library version, `-PtestVariant=wrongkind` has the wrong kind. `-PtestVariant=v2` is an update with the same key (version 1.5.2).
- Searching `cf` in the anime test source gets a Cloudflare style challenge that the host's WebView passes, searching `cfnever` gets one that never clears, so the error shows.
- `/repo/control?manga=v1|v2` switches which manga version the `test` repo lists, like `anime=v1|v2|otherkey` does for anime.
- The server needs the built test extension. The test video (`test-server/media/test-video.mp4`) is made locally with the ffmpeg command in the header of `server.mjs`.
- The signing keys for the test extensions are generated locally and are gitignored. Do not commit them.

## Self test

Only the `test` and `scratch` variants run it, never `release`. With the test server running, open this link on the device or emulator:

```
seanimemobile://core?host=selftest
```

It does not wait for a result. Each step is written to the log as an `AniyomiSelftest: ...` line (`native/src/aniyomi/selftest.ts`). A build without the host does nothing.

## Updating the host

The host classes are copies from Aniyomi (Apache-2.0). `native/modules/core-aniyomi/UPSTREAM.md` lists the commit they come from, every copied file, the local changes and the dependencies. Read it before you update.
