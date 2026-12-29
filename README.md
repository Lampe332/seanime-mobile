<h1 align="center">Seanime Mobile</h1>

<p align="center">
  <b>An Android app to watch anime, read manga and keep your AniList in sync.</b><br>
  Free, open source, no ads. It runs on your phone or tablet, so you don't need a PC or a server.
</p>

<p align="center">
  <a href="https://github.com/Lampe332/seanime-mobile/releases/latest"><img src="docs/images/readme/hero.webp" alt="Seanime Mobile: anime and manga in one app. One phone shows Discover, the other a manga." width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/Lampe332/seanime-mobile/releases/latest"><img src="docs/images/readme/download.svg" alt="Download the APK on GitHub Releases" height="52"></a>
  &nbsp;
  <a href="https://seanimemobile.com/#download"><img src="docs/images/readme/website.svg" alt="Download on seanimemobile.com" height="52"></a>
</p>

<p align="center">
  <a href="https://www.youtube.com/watch?v=Ewkl9bjW2QQ"><b>Watch the app tour</b> (2:19)</a>
  &nbsp; · &nbsp;
  <a href="https://www.youtube.com/watch?v=CuApI85gGWM">Watch the 3D trailer (1:31)</a>
</p>

<p align="center">
  <a href="https://github.com/Lampe332/seanime-mobile/releases/latest"><img src="https://img.shields.io/github/v/release/Lampe332/seanime-mobile?style=flat-square&label=version&color=6152df&labelColor=1b1a2b" alt="Latest version"></a>
  <img src="https://img.shields.io/badge/Android-7.0%2B-6152df?style=flat-square&labelColor=1b1a2b" alt="Android 7.0 or newer">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-6152df?style=flat-square&labelColor=1b1a2b" alt="License: GPL-3.0"></a>
</p>

<p align="center"><sub>Unofficial app, built on <a href="https://github.com/5rahim/seanime">Seanime</a> by 5rahim.</sub></p>

> [!NOTE]
> **The app starts empty.** It hosts nothing and comes without sources. You add streaming, torrent and manga sources yourself, and a short tour helps you on the first start.

## What it does

<p align="center">
  <img src="docs/images/readme/phone-discover.webp" alt="Discover with this season's anime, today's episodes and the Trending now row" width="24%">
  <img src="docs/images/readme/phone-anime.webp" alt="Episodes of an anime with Sub, Dub and download buttons. The source names are blurred." width="24%">
  <img src="docs/images/readme/phone-lists.webp" alt="My lists with progress on every cover" width="24%">
  <img src="docs/images/readme/phone-manga.webp" alt="The manga reader in long strip mode" width="24%">
</p>

- **Watch** online with Sub or Dub, by torrent, or through a debrid service.
- **Use your own library** on Jellyfin or Emby. Silo and Plex are in beta.
- **Read manga** as a long strip, page by page, or two pages side by side.
- **Download** episodes and chapters for the train. DRM-protected streams can't be saved.
- **Track** on AniList or MyAnimeList. If AniList is down, your changes wait on the phone and go out later.
- **Get a notification** when a new episode is out, and see what airs in the next two weeks.
- **Cast** to a TV over DLNA.

<p align="center">
  <img src="docs/images/readme/player.webp" alt="The player in fullscreen with Ambient light: the bars beside the video glow in its colors" width="100%">
</p>

The player is mpv, so MKV files with ASS subtitles, AC3 or DTS just play. The glow around the picture is Ambient light. It's off until you turn it on.

<p align="center">
  <img src="docs/images/readme/tablet.webp" alt="An anime page on a tablet: navigation and cover on the left, episodes on the right" width="100%">
</p>

Tablets get their own layout. The app speaks 16 languages, and an optional account syncs your devices with [end-to-end encryption](docs/ACCOUNT.md). Everything else is in the [full feature list](docs/FEATURES.md).

<sub>Screenshots from versions 4.6.1 and 4.6.2 on a Galaxy S22 Ultra and a Pixel Tablet.</sub>

## Before you install

- There is no version for iPhone, Windows or Android TV.
- Torrents run over your own connection.
- Debrid is untested on a real account so far. Casting was only tested on one LG TV.
- Already running a Seanime server? The official phone app is [Tenji](https://seanime.app/docs/tenji), and it may suit you better.

## Install

You need Android 7.0 or newer and an ARM processor, which nearly every phone and tablet has.

1. Open the [latest release](https://github.com/Lampe332/seanime-mobile/releases/latest) on your device and download the `Seanime-Mobile` APK (about 85 MB).
2. Open the file. Android asks once whether your browser may install apps. Allow it and go back.
3. Tap *Install*. If Play Protect warns you, that's because the app isn't from the Play Store: choose *More details*, then *Install anyway*.

New versions show up in the app itself. If you use Obtainium, there is a button for it on the [website](https://seanimemobile.com/#download).

## First start

1. Pick your language.
2. Log in with [AniList](https://anilist.co), or tap *Not now* and keep your lists on the phone.
3. Add a source under *More → Extensions → Marketplace*. The official marketplace has no streaming or manga sources right now, so you need a community one. The [setup guide](docs/SETUP.md) shows every tap.

Community extensions are scanned automatically, but nobody checks them by hand. Only install what you trust.

## Help

Most problems are answered in the [FAQ](docs/FAQ.md) or on the [help page](https://seanimemobile.com/help). For the rest, ask on [Discord](https://discord.gg/dxJdj5Dqt9).

Found a bug or have an idea? [Open an issue](https://github.com/Lampe332/seanime-mobile/issues/new/choose). Security problems go through [SECURITY.md](SECURITY.md), not the public issues.

## Privacy

Once a day the app sends a random ID and its version, so I can count how many people use it. No IP address, email or account is stored with it, and you can turn it off under *Settings → App → Privacy*. More in the [FAQ](docs/FAQ.md#what-does-the-daily-count-send) and on the [privacy page](https://seanimemobile.com/privacy).

## Code

React Native and Expo in TypeScript, in [`native/`](native/). Start with [BUILD.md](docs/BUILD.md) to build an APK and [CONTRIBUTING.md](CONTRIBUTING.md) before you change something. What's new in each version is in the [changelog](CHANGELOG.md).

This is a spare time project and stays free. If you want to say thanks, there is [Ko-fi](https://ko-fi.com/lampe332).

## Credits and license

Built on [Seanime](https://github.com/5rahim/seanime) by 5rahim (GPL-3.0). It started as a fork, and the first Android port was [Seanime Android](https://github.com/Pal-droid/Seanime-Android) by Pal-droid. Since 4.0 the app runs its own core, but the screens and the extension format still come from Seanime. It is not affiliated with Seanime or 5rahim.

The player is [mpv](https://mpv.io) through [expo-mpv](https://www.npmjs.com/package/expo-mpv). The native modules use [libtorrent](https://www.libtorrent.org), [BoringSSL](https://boringssl.googlesource.com/boringssl), [Boost](https://www.boost.org), [quickjs-ng](https://github.com/quickjs-ng/quickjs) and [libsodium](https://libsodium.org). Their license texts are in [`licenses/`](licenses/).

Seanime Mobile is licensed under the [GPL-3.0](LICENSE). This product uses the TMDB API but is not endorsed or certified by TMDB.

<sub>Lampe · Kanton Basel-Landschaft, Switzerland · info@seanimemobile.com · <a href="https://seanimemobile.com/imprint">Imprint</a> · <a href="https://seanimemobile.com/privacy">Privacy policy</a></sub>
