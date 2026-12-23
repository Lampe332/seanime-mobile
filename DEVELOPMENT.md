# Development

A short map for people who want to change the code. How to build an APK is in [docs/BUILD.md](docs/BUILD.md), and how to send a change is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Where things are

| Path | What it is |
|---|---|
| `native/` | The app: React Native and Expo in TypeScript |
| `native/src/main/` | The screens |
| `native/src/core/` | The app's own core: extensions, streams, library, downloads, torrents, trackers, account and more. It answers the screens on the device |
| `native/src/core/extensions/contract/` | Seanime's extension contract (`.d.ts` files). Do not edit it |
| `native/src/lib/` | Shared helpers: languages, updates, theme, navigation, backup |
| `native/src/lib/i18n/` | One JSON file per language, except English and German |
| `native/modules/` | Native modules for torrents, casting, downloads, encryption, extensions and Liquid Glass |
| `native/patches/` | Patches for npm packages, applied by `npm ci` |
| `account-server/` | The server for the optional account, a Cloudflare Worker. See its [README](account-server/README.md) |
| `licenses/` | License texts of the bundled libraries |
| `docs/` | Guides. The [index](docs/README.md) says which ones are for you |

The player is mpv through the npm package `expo-mpv`.

## Set up and check

You need Node 24. The tests need no device and no Android SDK.

```
cd native
npm ci
npm run typecheck
npm test
npm run lint
```

The workflow [`native-check.yml`](.github/workflows/native-check.yml) runs the same commands on every push and pull request that touches `native/`.

## Texts and languages

English and German stand next to each other in the code, as `t("English", "Deutsch")`. The other languages are JSON files in `native/src/lib/i18n/`, with the English text as the key. After you add or change a text, run this in `native/`:

```
node scripts/i18n-extract.mjs
```

It adds new texts to every language file with an empty value and keeps the existing translations. An empty value shows the English text. The words to use for recurring terms are in [`GLOSSARY.md`](native/src/lib/i18n/GLOSSARY.md). With `--check` it writes nothing and fails when a file is out of step.

## Releases

- The version is in `native/app.json`, and the tag is the same number with a `v`, for example `v4.6.0`.
- The APK in the release must be named `Seanime-Mobile-X.Y.Z.apk`. The in-app updater looks for that name.
- Release notes and new changelog entries follow the style in [AGENTS.md](AGENTS.md).
