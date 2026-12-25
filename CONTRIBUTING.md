# Contributing

Seanime Mobile is a spare time project by one person, so an answer can take a few days. Bug reports, translations and code are all welcome.

## Report a bug

Use the [bug form](https://github.com/Lampe332/seanime-mobile/issues/new/choose). The most useful part is the report from *Settings → Cache → Diagnostic report*, copied right after the bug happened. For questions and help with the setup, ask on [Discord](https://discord.gg/dxJdj5Dqt9).

Security problems go the private way described in [SECURITY.md](SECURITY.md).

## Improve a translation

The languages are JSON files in [`native/src/lib/i18n/`](native/src/lib/i18n/), with the English text on the left and the translation on the right. Change the right side only and keep placeholders such as `{0}`. English and German are in the code itself. If you only spotted a wrong word, an issue is enough.

## Change code

1. For anything bigger than a small fix, open an issue first, so you don't work on something that doesn't fit.
2. Fork the repository and make a branch from `main`.
3. Read [DEVELOPMENT.md](DEVELOPMENT.md) to find your way around the code.
4. In `native/`, run `npm run typecheck`, `npm test` and `npm run lint`.
5. Open a pull request with one topic. Say what changes for the user and how you tested it.

Some rules for this repository:

- Don't add sources, links to content or extensions. The app starts empty on purpose.
- Keep the names and shapes extensions see (Seanime's plugin API). Extensions from other people rely on them.
- Don't commit signing keys, tokens or `.env` files.

Your contribution is licensed under the [GPL-3.0](LICENSE), like the rest of the app.
