# Setup guide

New to Seanime Mobile? Do these steps in order and you'll be watching in about five minutes. Every step says exactly what to tap.

**You need** an Android phone or tablet with Android 7.0 or newer. iPhones and iPads won't work. There's no iOS version, so there's no .ipa file either.

Stuck? Ask in the [Discord](https://discord.gg/dxJdj5Dqt9) (channel `#help`) with the step number and what you see on screen. A screenshot helps a lot.

## Step 1: Download and install

1. On your phone, open the [latest release](https://github.com/Lampe332/seanime-mobile/releases/latest).
2. Under **Assets**, tap the **Seanime-Mobile** file that ends in **.apk** (about 75 MB).
3. When the download is done, open it from your notifications or your Downloads folder.
4. The first time, Android asks if your browser or file manager may install unknown apps. Allow it and go back.
5. Tap **Install**.
6. Play Protect may warn you because the app isn't from the Play Store. Tap **More details**, then **Install anyway**. If it asks to send the app for a security scan, **Don't send** is fine.
7. Tap **Open**.

Something went wrong here? [seanimemobile.com/help](https://seanimemobile.com/help) goes through these steps one by one and shows how to check the file's checksum.

## Step 2: First start

1. Pick your language and tap **Get started**.
2. The app asks you to connect AniList.
   - Got an account? Tap **Log in with AniList**, allow access on AniList and copy the code it shows. Back in the app it finds the code and offers **Connect**. Tap it and your lists show up. No account yet? It's free at [anilist.co](https://anilist.co).
   - Don't want AniList? Tap **Not now**. You get a local account and your lists stay on the phone. You can sign in later and upload them.
3. Home looks empty. That's normal. The app ships without any sources and you add them next. A short tour walks you through steps 3 and 4. **Later** skips it, and a setup card on Home starts it again.

The tabs at the bottom are **Home**, **My Lists**, **Discover**, **Downloads** and **More**. Search is the magnifier at the top of Home and Discover.

## Step 3: Add the community marketplace

Sources are small extensions that tell the app where to find episodes and chapters. The official Seanime marketplace is set by default, but right now it has no streaming or manga sources. You get those from the community marketplace by Bas1874.

1. Copy this link:
   ```
   https://raw.githubusercontent.com/Bas1874/Seanime-Marketplace/main/Marketplace/Main.json
   ```
2. In the app tap **More**, then **Extensions**.

   <img src="images/setup/01-more-menu.png" width="270" alt="The More menu with Extensions">

3. Open the **Marketplace** tab and tap **Add marketplace**. If you already switched once, the button says **Change**.
4. Tap **Paste link**, check the preview, then tap **Add**.

   <img src="images/setup/04-marketplace-change.png" width="270" alt="The Add marketplace sheet with Paste link">

Community extensions get scanned automatically, but nobody checks them by hand. Only install what you trust. Want the official marketplace back? Tap **Change** and pick **Official marketplace** under **Switch to**.

## Step 4: Install a streaming and a manga source

1. Still in **Extensions → Marketplace**, tap the **Streaming** chip at the top.

   <img src="images/setup/03-extensions-marketplace.png" width="270" alt="The Marketplace tab with the Streaming and Manga chips">

2. Tap a source. **Does it work?** tests it first. Then tap **Install**.

   <img src="images/setup/05-source-install.png" width="270" alt="Source details with the Install button">

3. Tap the **Manga** chip and install one manga source the same way.
4. Switch to the **Installed** tab and check that both are there.

   <img src="images/setup/02-extensions-installed.png" width="270" alt="The Installed tab">

## Step 5: Watch your first episode

1. Open **Discover**, or use the magnifier to search, and tap a show.

   <img src="images/setup/06-discover.png" width="270" alt="Discover">

2. Above the episode list, switch to **Online** (or **Online streaming**). The **Source** field picks the source. Leave **Server** as it is. **Sub** and **Dub** sit right below.
3. Tap an episode. It starts playing.

   <img src="images/setup/07-anime-page-online.png" width="270" alt="An anime page with the Online tab">

Episode won't start or keeps loading? It's almost always the source. Switch the source or the server and try again. Keep your extensions up to date too: in **Extensions**, the round arrow at the top checks for updates.

## Step 6: Read manga

1. Search for a manga and open it.
2. Tap a chapter, or **Start reading** at the top. The arrow on the right of a chapter downloads it.
3. If you're signed in to AniList, your progress goes to your list by itself.

   <img src="images/setup/09-manga-page.png" width="270" alt="A manga page with its chapters">

## Extras

### Torrents

Install a torrent source from the marketplace, then switch the anime page to **Torrent**. The app streams torrents itself, you don't need another app. Torrents use your connection, mobile data included, and the app asks before one starts on mobile data. Debrid is optional and sits in **More → Settings → Torrents & debrid**.

<img src="images/setup/08-anime-page-torrent.png" width="270" alt="An anime page with the Torrent tab">

### Your own files

1. Go to **More → Settings → Local library**.

   <img src="images/setup/10-settings.png" width="270" alt="Settings">

2. Tap **Library folder** and pick the folder with your episodes. The app needs **All files access** to read it.

   <img src="images/setup/11-settings-library-folder.png" width="270" alt="Local library settings">

3. Your episodes then show up on the anime page under **Library**.

### Offline

Tap **Download** on the anime page and watch later without internet. Finished downloads are in the **Downloads** tab.

### Updates

The app checks GitHub for a new version every time it starts. Want a ping when one drops? Join the [Discord](https://discord.gg/dxJdj5Dqt9) and grab the **Release Pings** role.

## For developers

This part is for building the app yourself. Paths are relative to the repository root.

### Build with and without APK extensions

The app can load Aniyomi-style APK extensions through a host module (`native/modules/core-aniyomi`). It is optional.

```
powershell.exe -NoProfile -ExecutionPolicy Bypass -File native/scripts/build-android.ps1 -ToolchainRoot '<tools>'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File native/scripts/build-android.ps1 -ToolchainRoot '<tools>' -WithoutAniyomi
```

- Each variant in `native/app-variants.json` has an `aniyomi` key. The host is built in only when it is `true` and you did not pass `-WithoutAniyomi`. A variant without the key is always built without it.
- A build without the host is named `...-noaniyomi.apk`.
- The build script runs `native/scripts/check-aniyomi-apk.ps1` on every APK and fails if the result does not match.

### Check an APK

```
powershell.exe -NoProfile -File native/scripts/check-aniyomi-apk.ps1 -Apk <file.apk> -Expect present -BuildTools <build-tools dir>
powershell.exe -NoProfile -File native/scripts/check-aniyomi-apk.ps1 -Apk <file.apk> -Expect absent
```

- `-Expect absent` prints `PASS absent` when the APK has no host asset, no `libquickjs.so` and no "aniyomi" or "tachiyomi" text anywhere in it.
- `-Expect present` prints `PASS present jar=<MB> so=<KB>` when the host jar, the native libraries and the `:aniyomi` service are all there. It needs `-BuildTools`.
- Exit code 0 means pass, 1 means at least one finding.

### Host build

The host is its own Gradle project in `native/modules/core-aniyomi/host`, separate from the app build. Run these tasks there:

- `testDebugUnitTest` runs the unit tests.
- `packageHostJar` packs the host into `assets/aniyomi-host.jar`.

### Test server and test extensions

For testing without a real source:

- `native/modules/core-aniyomi/test-server/server.mjs` is a small Node server on port 8790 (`TEST_SERVER_PORT` changes it). The emulator reaches it at `http://10.0.2.2:8790`. Start it with `node native/modules/core-aniyomi/test-server/server.mjs`.
- `native/modules/core-aniyomi/test-extension` is the anime test extension. `testExtensionApk` builds it. `-PtestVariant=v2` is an update with the same key, `-PtestVariant=otherkey` is signed with another key.
- `native/modules/core-aniyomi/test-extension-manga` is the manga one. `testExtensionMangaApk` builds it. `-PtestVariant=old` uses a too old library version, `-PtestVariant=wrongkind` has the wrong kind. `-PtestVariant=v2` is an update with the same key (version 1.5.2).
- Searching `cf` in the anime test source gets a Cloudflare style challenge that the host's WebView passes, searching `cfnever` gets one that never clears, so the error shows.
- `/repo/control?manga=v1|v2` switches which manga version the `test` repo lists, like `anime=v1|v2|otherkey` does for anime.
- The server needs the built test extension. The test video (`test-server/media/test-video.mp4`) is made locally with the ffmpeg command in the header of `server.mjs`.
- The signing keys for the test extensions are generated locally and are gitignored. Do not commit them.

### Self test

Only the `test` and `scratch` variants run it, never `release`. With the test server running, open this link on the device or emulator:

```
seanimemobile://core?host=selftest
```

It does not wait for a result. Each step is written to the log as an `AniyomiSelftest: ...` line (`native/src/aniyomi/selftest.ts`). A build without the host does nothing.

### Updating the host

The host classes are copies from Aniyomi (Apache-2.0). `native/modules/core-aniyomi/UPSTREAM.md` lists the commit they come from, every copied file, the local changes and the dependencies. Read it before you update.
