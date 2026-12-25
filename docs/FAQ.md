# FAQ

The [README](../README.md) has the short version. The [setup guide](SETUP.md) goes from the download to the first episode, and the [help page](https://seanimemobile.com/help) covers installing and common problems. For anything else, ask on [Discord](https://discord.gg/dxJdj5Dqt9).

## Using the app

### The pages say "No content yet"

That's normal on a fresh install. Connect AniList to see your lists and the catalog, then install a source to watch or read.

### An episode won't play

It's almost always the source. Pick another server or source on the anime page, and keep your extensions up to date under *More → Extensions*.

### Do I need an AniList account?

No. The local account keeps lists and progress on the device. If you sign in to AniList later, *Upload local lists* moves them over.

### Do I need a Seanime account, and can its server read my data?

You only need it to sync several devices. Your data is encrypted on the device, so the server can't read it. There is one exception: the setting *Sign in with an email code only* gives the server a copy of your key while it is on. It is off by default. The details are in [Account and sync](ACCOUNT.md).

### Which debrid services work?

TorBox, Real-Debrid, AllDebrid, Premiumize and Offcloud. None of them has been tested with a real account yet, so please report what you find.

### Are torrents safe to use on mobile data?

They use your own connection, and the app asks before it starts one on mobile data. You need a torrent provider, which you install as an extension.

### Who checks the extensions?

Community extensions are scanned automatically, but nobody checks them by hand. This project has nothing to do with their content. APK extensions are programs by third parties that run with the app's permissions, so they are off by default.

### What was tested for casting and Nakama?

Casting was tested on one LG TV, without checking subtitles there. Nakama was tested as a guest of Seanime on a PC.

### Which languages does the app speak?

English, German, Spanish, Russian, Simplified Chinese, Brazilian Portuguese, French, Japanese, Korean, Italian, Polish, Turkish, Indonesian, Vietnamese, Thai and Arabic.

## Installing and updating

### How do updates work?

When it starts, the app looks for a new release on GitHub and offers it. It only installs a download that matches the checksum GitHub publishes. You can check the SHA-256 checksum yourself too, the [help page](https://seanimemobile.com/help) shows how.

### Android says "App not installed" when I update

An update must be signed with the same key as the installed app, and every release here is. If you have a self-built or third-party version, uninstall it first. Its downloads are deleted with it.

### I'm still on 2.0.33 and the update fails

The updater of 2.0.33 refuses newer versions with "APK does not support this device". Download the APK by hand and install it over the old app. Your data stays, and downloads and extensions are taken over on the first start.

### Will there be a version for iPhone, PC or TV?

An iPhone version isn't planned. Building one needs a Mac, and it is hard to get an app like this onto iPhones. If you have a Mac, know iOS and want to help, write on [Discord](https://discord.gg/dxJdj5Dqt9). On a PC, use the original [Seanime](https://github.com/5rahim/seanime). Android TV might come later.

## Privacy

### What does the daily count send?

Once a day the app sends a random install ID and its version to `api.seanimemobile.com/v1/ping`. The server keeps a hash of that ID with the day and the version for 400 days, and never your IP address, email or account. You can turn it off under *Settings → App → Privacy → Send anonymous usage count*.

### What else does the app send?

Trackers and media servers only get data after you connect them. The [privacy page](https://seanimemobile.com/privacy) lists everything the app sends and what its permissions are for.
