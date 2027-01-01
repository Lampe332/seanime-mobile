## What's new?

- 🎉 Account: **Everything the same on all devices** is a new switch under Settings → Account. Turn it on and your other devices take over the look of this one, including the settings you never touched. Every device needs 4.6.4 for it
- 🎉 Downloads: The download sheet shows the real quality and about how big an episode is before you start. If a source has no 360p, it says so and names what you get instead
- ⚡️ Online streaming: Episodes start in about half the time. In an Android emulator with four shows, the first picture came after 4.6 seconds instead of 9.5, and after 4 instead of 11 for the next episode
  - The player used to load the beginning of every episode twice. It doesn't anymore, which also saves data
  - The first good source plays right away while the app keeps looking for other languages and subtitles. Your extension has to support this, Medley does from 0.24.7 on
- ⚡️ Online streaming: The next episode is looked up while you still watch the current one
- 🎉 Downloads: Pick the language right in the download sheet, next to the quality. Your extension has to name its languages, Medley does
- ⚡️ Downloads: Streamed episodes load several parts at once. In an Android emulator a German episode took 18 seconds instead of 64, and an Italian one 20 instead of 206. How much you gain depends on the source
- ⚡️ Anime pages: A list of episodes you opened before shows at once and refreshes in the background
- ⚡️ Player: The subtitle you use loads first, the others follow while the episode plays
- ⚡️ Discover and anime pages: They open without the long hangs, because only what is near the screen gets built
- ⚡️ Home: Your library comes first when the app starts
- ⚡️ Account: Changes upload after a few seconds
- 🦺 Player: **Quality** lists the resolutions a stream really has and plays the one you pick. It used to play the highest one no matter what you chose. The next episode keeps your choice
- 🦺 Downloads: When a source refuses or closes for a while, another one in the same language takes over
- 🦺 Downloads: An episode with several audio tracks is saved in the language you picked
- 🦺 Player: The arrows beside the small player start the episode. With Play as soon as it opens turned off, they used to leave it on pause
- 🦺 Player: The sleep timer and the next episode also work in picture in picture and in the background
- 🦺 Online streaming: If your server doesn't have an episode, another one steps in for that episode only
- 🦺 Downloads: One broken subtitle file no longer ends the whole download
- 🦺 Downloads: With Delete watched episodes on, a watched episode also goes when you closed the app before it ended
- 🦺 Manga: The download queue continues after a restart, unless you stopped it yourself
- 🦺 Manga: Next chapter stays in your language when another language of it is downloaded
- 🦺 Manga: In the long strip, the page slider stays on the page you picked while the pages above it load
- 🦺 Home: An anime you delete from your list no longer comes back under Continue watching. Deleting it also removes it from your history
- 🦺 Home: A new title language on AniList shows up without a restart
- 🦺 Lists: Without an AniList account, finishing a rewatch now counts. Specials no longer put an anime on your list
- 🦺 Cast: A DLNA TV that stops late no longer ends Google Cast

I haven't timed this on a real phone yet, so tell me how it feels on yours. If an episode still takes long, write me the title and your extension on [Discord](https://discord.gg/dxJdj5Dqt9) or [open an issue](https://github.com/Lampe332/seanime-mobile/issues/new/choose).
