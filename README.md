<p align="center">
  <img src="docs/images/readme/logo.png" alt="Seanime Mobile logo" width="96" height="96">
</p>

<h1 align="center">Seanime Mobile</h1>

<p align="center">
  <b>An Android app to stream and download anime, read manga, and keep your AniList in sync.</b><br>
  Free and open source, without ads. Everything runs on your phone or tablet, so you need no PC and no server.
</p>

<p align="center">
  <a href="https://github.com/Lampe332/seanime-mobile/releases/latest"><img src="docs/images/readme/download.svg" alt="Download the APK on GitHub Releases" height="52"></a>
  &nbsp;
  <a href="https://seanimemobile.com/#download"><img src="docs/images/readme/website.svg" alt="Download on seanimemobile.com" height="52"></a>
</p>

<p align="center">
  <a href="https://github.com/Lampe332/seanime-mobile/releases/latest"><img src="https://img.shields.io/github/v/release/Lampe332/seanime-mobile?style=flat-square&label=version&color=6152df&labelColor=1b1a2b" alt="Latest version"></a>
  <img src="https://img.shields.io/badge/Android-7.0%2B-6152df?style=flat-square&labelColor=1b1a2b" alt="Android 7.0 or newer">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-6152df?style=flat-square&labelColor=1b1a2b" alt="License: GPL-3.0"></a>
</p>

<p align="center">
  <img src="docs/images/readme/phone-discover.webp" alt="Discover with this season's anime, genre buttons and the Trending now row" width="24%">
  <img src="docs/images/readme/phone-anime.webp" alt="An anime page with title, progress, Add to list and the Online streaming tab" width="24%">
  <img src="docs/images/readme/phone-schedule.webp" alt="The schedule with the airing times of the next episodes" width="24%">
  <img src="docs/images/readme/phone-manga.webp" alt="The manga reader in long strip mode" width="24%">
</p>

<p align="center"><sub>Unofficial app, built on <a href="https://github.com/5rahim/seanime">Seanime</a> by 5rahim. There is also a <a href="https://youtu.be/JqeoSkabkFE">video of the app</a>, recorded with version 4.3.1.</sub></p>

**The app starts empty.** It hosts no content and comes without sources. You add streaming, torrent and manga sources yourself, and the app walks you through it on the first start.

## Features

- **Watch** online with Sub or Dub, by torrent, or through a debrid service (TorBox, Real-Debrid, AllDebrid, Premiumize, Offcloud). The player is mpv, so AC3, DTS, ASS subtitles and all tracks of an MKV work.
- **Download** episodes, torrents and manga chapters for offline use. Streams protected by DRM can't be downloaded.
- **Read manga** as a long strip, page by page, or two pages side by side.
- **Track** your AniList or MyAnimeList lists. If AniList is down, your changes wait on the phone and go out later. SIMKL can receive your watch progress too.
- **Follow the schedule** for the next two weeks and get a notification when a new episode is out.
- **Cast** to a TV over DLNA, or play the library of a Seanime server on your PC through Nakama.
- **Use your own media server.** Jellyfin and Emby are supported, Silo and Plex are in beta.
- **Sync your devices** with an optional Seanime account. Settings, watch positions, history and extensions are end-to-end encrypted. [How the account works](docs/ACCOUNT.md).
- **Make it yours.** Two looks, a light mode, six accent colors or your own, and a separate layout for tablets.

The app speaks 16 languages: English, German, Spanish, Russian, Simplified Chinese, Brazilian Portuguese, French, Japanese, Korean, Italian, Polish, Turkish, Indonesian, Vietnamese, Thai and Arabic.

There is more, from Anime4K upscaling to a home screen widget. See the [full feature list](docs/FEATURES.md).

<p align="center">
  <img src="docs/images/readme/tablet.webp" alt="An anime page on a tablet: side navigation, cover and progress on the left, the episode preview on the right. The source names are blurred." width="100%">
</p>

<p align="center"><sub>Screenshots from versions 4.3.1 and 4.5.0 on a Galaxy S22 Ultra and a Pixel Tablet.</sub></p>

## Install

You need a phone or tablet with an ARM processor and Android 7.0 or newer.

1. On your device, open the [latest release](https://github.com/Lampe332/seanime-mobile/releases/latest) and download the `Seanime-Mobile` APK under *Assets*. It is about 85 MB.
2. Open the file. The first time, Android asks you to allow *Install unknown apps* for your browser or file manager. Allow it and go back.
3. Tap *Install*. Play Protect may warn you because the app is not from the Play Store. Choose *More details*, then *Install anyway*.

Do you use Obtainium? The [website](https://seanimemobile.com/#download) has a button for it. If you get stuck, the [help page](https://seanimemobile.com/help) goes through every step and shows how to check the file's SHA-256 checksum.

After that, the app offers updates itself. It looks for a new release here when it starts, and it only installs a download that matches the checksum GitHub publishes.

> [!IMPORTANT]
> **Still on 2.0.33?** Its updater refuses newer versions with "APK does not support this device". Download the APK by hand and install it over the old app. Your data stays, and downloads and extensions are taken over on the first start.

## First start

1. Pick your language and tap *Get started*.
2. Log in with [AniList](https://anilist.co), which is free, or tap *Not now* and use a local account that stays on the phone.
3. Add sources. A short tour opens the marketplace for you. You can also get there later under *More → Extensions → Marketplace*. The official Seanime marketplace is set by default, but it currently has no streaming or manga sources. For those you add a community marketplace.

The [setup guide](docs/SETUP.md) shows every tap with screenshots, from the download to the first episode.

This project has nothing to do with the content of extensions. Community extensions are scanned automatically, but nobody checks them by hand, so only install what you trust. APK extensions are programs by third parties that run with the app's permissions. They are off by default.

## Good to know

- There is no version for iOS, Windows or Android TV.
- Torrents need a torrent provider you install, and they use your own connection. The app asks before it starts one on mobile data.
- Debrid has not been tested on real hardware yet. Casting was tested on an LG TV, without checking subtitles there. Nakama was tested as a guest of Seanime on a PC.
- The official Seanime app for phones is [Tenji](https://seanime.app/docs/tenji), a client for a Seanime server. Seanime Mobile works without a server. If you already run one, Tenji may suit you better.

## FAQ

### The pages say "No content yet"

That is normal on a fresh install. Connect AniList to see your lists and the catalog, and install a streaming or manga source to watch and read. See [First start](#first-start).

### An episode won't play

It is almost always the source. Pick another server or source on the anime page, and keep your extensions up to date under *More → Extensions*.

### Android says "App not installed" when I update

An update must be signed with the same key as the installed app, and every release here is. If you have a self-built or third-party version, uninstall it first. Its downloads are deleted with it.

### Do I need an AniList account?

No. The local account keeps lists and progress on the device. If you sign in to AniList later, *Upload local lists* moves them over.

### Do I need a Seanime account, and can its server read my data?

You only need it to sync several devices. Your data is encrypted on the device, so the server can't read it. There is one exception: the setting *Sign in with an email code only* gives the server a copy of your key while it is on. It is off by default. The details are in [Account and sync](docs/ACCOUNT.md).

### Will there be a version for iPhone, PC or TV?

An iPhone version isn't planned. Building one needs a Mac, and it is hard to get an app like this onto iPhones. If you have a Mac, know iOS and want to help, write on [Discord](https://discord.gg/dxJdj5Dqt9). On a PC, use the original [Seanime](https://github.com/5rahim/seanime). Android TV might come later.

### Where do I get help?

The [help page](https://seanimemobile.com/help) covers installing, updates and common problems. For anything else, ask on [Discord](https://discord.gg/dxJdj5Dqt9).

## Privacy

Once a day the app sends a random install ID and its version to `api.seanimemobile.com/v1/ping`, so the project can count how many people use it. The server keeps a hash of that ID with the day and the version for 400 days, and never your IP address, email or account. You can turn it off under *Settings → App → Privacy → Send anonymous usage count*.

Trackers and media servers only get data after you connect them. The [privacy page](https://seanimemobile.com/privacy) lists everything the app sends and what its permissions are for.

## Build it yourself

The app is in [`native/`](native/): React Native and Expo in TypeScript, with a few native modules. [docs/BUILD.md](docs/BUILD.md) explains how to build an APK on Windows. The server for the optional account is a Cloudflare Worker in [`account-server/`](account-server/).

## Contribute

- Found a bug or have an idea? [Open an issue](https://github.com/Lampe332/seanime-mobile/issues/new/choose). For bugs, paste the report from *Settings → Cache → Diagnostic report*.
- Want to change code or a translation? Read [CONTRIBUTING.md](CONTRIBUTING.md).
- Found a security problem? Please report it privately, as described in [SECURITY.md](SECURITY.md).

The app is a spare time project and stays free. If you want to say thanks, you can [buy me a coffee on Ko-fi](https://ko-fi.com/lampe332). What changed in each version is in the [changelog](CHANGELOG.md).

## Credits and license

Seanime Mobile is built on [**Seanime**](https://github.com/5rahim/seanime) by **5rahim**, licensed under the GPL-3.0. It started as a fork and carried the whole Seanime server in the APK up to version 3.0. Since 4.0 it runs its own core, written in TypeScript. The screens are derived from Seanime's web interface (seanime-web), and the extension format and contract are Seanime's. Seanime Mobile is not affiliated with Seanime or 5rahim.

- [Seanime Android](https://github.com/Pal-droid/Seanime-Android) by Pal-droid: the original Android port ([original README](docs/upstream/README.md))
- [mpv](https://mpv.io) through [expo-mpv](https://www.npmjs.com/package/expo-mpv): the player
- [libtorrent](https://www.libtorrent.org) (BSD-3-Clause), [BoringSSL](https://boringssl.googlesource.com/boringssl), [Boost](https://www.boost.org) (Boost Software License 1.0), [quickjs-ng](https://github.com/quickjs-ng/quickjs) (MIT) and [libsodium](https://libsodium.org) (ISC) in the native modules

The full license texts of these and the bundled JavaScript libraries are in [`licenses/`](licenses/). The old server code and the earlier apps are still in the git history.

Seanime Mobile is licensed under the GPL-3.0 ([LICENSE](LICENSE)). The app hosts no content. It only shows what your installed extensions provide.

## Legal

Lampe · Kanton Basel-Landschaft, Switzerland · info@seanimemobile.com. Full details are in the [imprint](https://seanimemobile.com/imprint).

- Website: [seanimemobile.com](https://seanimemobile.com)
- Privacy policy: [seanimemobile.com/privacy](https://seanimemobile.com/privacy)
- Imprint: [seanimemobile.com/imprint](https://seanimemobile.com/imprint)

This product uses the TMDB API but is not endorsed or certified by TMDB.

Unofficial app, built on Seanime by 5rahim. No ads. The only usage data is the anonymous daily count described under [Privacy](#privacy), and you can turn it off. The same details are in the app under *Settings → About → Legal*.
