# All features

The [README](../README.md) has the short version. This page lists what else the app can do and where to find it. The [setup guide](SETUP.md) explains how to get from the download to the first episode.

The app comes without sources. Everything about watching and reading below needs a source, an addon, a media server or files of your own.

## Watching

- Online streaming with Sub or Dub, and a choice of source and server on the anime page.
- Torrent streaming inside the app. The results are cards with group, resolution, seeders and codec, and *Best match* marks the one that auto select would pick. The app reads these details from the release name when a provider leaves them out.
- While a torrent stream loads, the player shows the stage, the loaded share, speed, peers and seeders. If there are no seeders, you can pick another torrent right away.
- *Preload the next episode* loads the next torrent episode in the background. It never slows down the running stream and never uses mobile data. You find it under *Settings → Torrents & debrid*.
- *Keep in library* in the player menu keeps a streamed torrent as a download. Without it, the file is deleted when the player closes.
- APK extensions and Stremio stream addons as extra sources. APK extensions are off by default, because they are programs by third parties and run with the app's permissions.
- Skip times for openings and endings. IntroDB fills in for files without chapters.
- Subtitles in several sizes, with a *Bold* switch and an outline. You set them in the player or under *Settings → Playback*.
- Ambient light: in fullscreen, the black bars around the video glow in its colors. Soft or Vivid, under *Settings → Playback → Picture*. It is off by default and uses more battery.
- The audio list shows every language your source has for the episode, if the extension names them. Switching carries on at the same spot.
- Anime4K upscaling on the device, Fast or Quality, under *Settings → Playback*. It is off by default, and higher levels use more battery.
- External players such as VLC. When you come back, the app asks *Mark episode N as watched?* It only asks when *Update progress automatically* is on and you spent at least 60 seconds in the other app.
- Casting to a TV over DLNA.

## Downloads

- Episodes and manga chapters for offline use. Streams protected by DRM can't be downloaded.
- Torrent downloads with speed limits, a queue, and a choice of single files from a batch. *Stop sharing when finished* pauses a torrent once it is complete.
- Progress, speed and time left in the notification, and a notice when a download finishes or fails.
- A download that doesn't fit into your free storage is refused before it starts, and the app shows the numbers.
- The app can fetch the next one to three episodes of what you're watching on its own, on Wi-Fi only, and delete the ones you've watched. Both are off by default.
- In the torrent search, filters fold away and *Largest* sorts the biggest releases to the top. The copy button or a long press copies the magnet link.

## Manga

- Long strip, page by page, or two pages side by side.
- The double-page mode pairs pages correctly for both reading directions. Wide spreads stand alone, and *Page offset* moves the pairs. On a tablet, *Automatic* shows two pages in landscape and one in portrait.
- The Manga tab continues where you stopped.
- The app can notify you when a manga on your list gets a new chapter.

## Lists and tracking

- AniList or MyAnimeList as your list, or a local account that stays on the phone. *Upload local lists* moves a local list to AniList later.
- SIMKL can receive your watch progress, and an MDBList key adds ratings. A TMDB token of your own fills in missing episode titles. All of these are under *Settings → Tracking services*. Their keys and sign-ins stay on the phone and are not part of the account sync.
- If AniList is down or stops accepting your sign-in, your changes wait on the phone and are sent later.
- *More → History* lists what you watched and read, day by day.
- Incognito mode pauses the history and the automatic progress updates. An episode you mark yourself still goes to AniList.
- Long-press a cover for quick actions such as add to list, +1 episode or chapter, and continue reading.
- *Your year* sums up a year of your lists with finished titles, episodes, estimated watch time, top genres and studios. You can share it as a picture.

## Finding something new

- Discover shows the current season, trending titles and *Because you watched* rows, which come from AniList recommendations for the titles you finished last.
- The schedule shows the next two weeks. *More → Updates* collects new episodes and chapters since your last visit.
- Anime that AniList doesn't have appear in the search under *More sources*, found on TVmaze. You can stream them and keep them in *My shows*. Their progress stays on the phone.
- Tap a studio, staff member or author to see everything they worked on.

## Extensions

- *Does it work?* tests a source before you install it.
- *Add to app* links on a marketplace page open the app and add the marketplace.
- A short tour on the first start opens the marketplace and helps you add a source and sign in to AniList. *Later* puts it off, and a card on Home starts it again.

## Media servers and Seanime on a PC

- Sign in to your own Jellyfin or Emby server. Silo and Plex are in beta, and Plex signs in with a PIN.
- The server's series are matched to AniList titles, show up in your library and play in the app's player, with text subtitles from the server. You can fix a wrong match by hand.
- The app only talks to the server address you enter. Your password is used to sign in and is not saved. *Report progress to the server* is off by default.
- Nakama plays the library of a Seanime server on your PC.

## Look and navigation

- Two looks, Classic and New, which you can also mix part by part. Add Liquid Glass and switch between light and dark. *Settings → UI* shows your real pages in a small preview while you choose.
- A set of accent colors or your own, AMOLED black, a banner from six pictures or your own photo, and three card sizes, under *Settings → Appearance*. You can also turn off the big banner on anime pages.
- Tablets get a navigation rail and settings in two panes. On anime pages the cover stays in place while the episodes scroll.
- The bottom bar has Home, My Lists, Discover, Downloads and More. You can change it, and *Settings → App → Reset navigation* brings the default back.
- A *Continue watching* widget for the home screen. Add it from *Settings → App*.
- A short logo animation with sound at the start. Tap to skip it, or turn it off under *Settings → Appearance*.
- 16 languages. On Android 13 and newer you can also pick the app's language in Android's settings, and the app stays in step.

## Backup, privacy and help

- *Settings → App → Backup* writes settings, watch positions, playlists, extensions, titles from TVmaze and the local account's lists into one file. Of APK extensions it only keeps the repos, so you install those again. Restore shows what the file holds before it changes anything, and you can undo the last restore. Tokens and passwords never go into the file.
- An app lock with your phone's own fingerprint, face or screen lock. While it is on, the recent apps screen shows no preview. The app only learns whether the phone was unlocked, never a fingerprint or face.
- An optional account that syncs your devices. See [Account and sync](ACCOUNT.md).
- A search field above the settings finds any setting by name and jumps to it.
- *Settings → Cache → Diagnostic report* copies or shares a report for a bug report with app and Android version, device, language and recent log lines. Sign-ins, email addresses, links, file paths and your AniList name are left out.

## What the app does not have

Versions before 4.0 carried the Seanime server in the APK. Some features depend on that server and are not part of the app today:

- plugins and Discord status
- Nakama watch parties and cloud rooms
- filler marking and custom source lists
- debrid downloads into a folder
- following the progress inside an external player while it runs
- searching other manga sources, and local manga
- *Export library data*, which Backup replaces
