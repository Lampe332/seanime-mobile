# Changelog

All versions of Seanime Mobile. Downloads: [Releases](https://github.com/Lampe332/seanime-mobile/releases).

## 4.6.5 (versionCode 40605)

- 🎉 Downloads: The download sheet is new. Pick the episodes (this one, the next 5, all of them, or from and to), then the language, then the quality. It only lists what the source really has, each with its size, and the button says how much the whole lot is
- 🎉 Downloads: If your phone has no room for what you picked, the sheet says so before you tap
- 🎉 Downloads: **Try all again** brings back every failed episode at once
- ⚡️ Player: The first episode starts much sooner. On a Galaxy S22 Ultra, four shows took between 3.2 and 5.1 seconds to the first picture, now it's 1.2 to 2. The player used to read every font on the phone before it opened the video
- ⚡️ Player: The next episode can start in about a second. Watch for 20 seconds and open the controls, then the app looks it up ahead. Skip on faster than that and it takes as long as before
- ⚡️ Player: An episode you tap in the list plays at once, also with Play as soon as it opens turned off
- ⚡️ Player: If your connection drops and comes back, the episode continues by itself where you were
- ⚡️ Downloads: When your connection or the source goes away, the whole queue waits and then continues. It used to fail one episode after another, each with its own notification
- ⚡️ Downloads: A full phone stops the queue once instead of failing every episode in it
- ⚡️ Downloads: Huge queues stay usable. I tried it with all 1180 episodes of One Piece: the next three are listed, the others fold away
- ⚡️ Downloads: Stopping or removing a download works at once. With a silent server it could take up to a minute
- ⚡️ Extensions: If you never set a subtitle language in Medley, it now follows the language of the app
- 🦺 Downloads: An episode that is loading shows its real size. It used to promise three times as much at the start, so an episode of 124 MB said 424
- 🦺 Downloads: An error page or half an answer from a server is no longer saved as video
- 🦺 Downloads: A last piece that only trickles in no longer keeps an episode at 99%
- 🦺 Downloads: When a source refuses its playlist, the next source gets its turn
- 🦺 Downloads: Waiting and loading episodes no longer say Saved
- 🦺 Player: A stream that breaks off no longer counts as watched to the end
- 🦺 Player: Skipping before the first picture works
- 🦺 Player: Medley's English subtitles are listed as English. The menu used to say they weren't in this episode
- 🦺 Navigation: The labels in the bottom bar no longer stay tiny after picture in picture

## 4.6.4 (versionCode 40604)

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

## 4.6.3 (versionCode 40603)

- ⚡️ Discover: Coming back to Discover is smoother. On a Galaxy S22 the hang went from over 100 ms to under 50 ms
- ⚡️ Online streaming: The episode grid of a long series like One Piece opens faster
- ⚡️ Online streaming: Tap an episode far down the list and the page scrolls up to the player
- ⚡️ Online streaming: If you tap through episodes quickly, only the last one is looked up, so it starts sooner
- ⚡️ Manga: Go to chapter opens the list right at that chapter. In manga with over 1,000 chapters it used to build every row above it first
- ⚡️ Search: The tag list is up to date with AniList again, 430 tags instead of 417
- 🦺 Local library: Choose folder works again
- 🦺 Local library: Only anime on my AniList in the scan window keeps your choice when your list reloads
- 🦺 Settings: Opening Settings from More shows the overview every time, not the area you had open last
- 🦺 Start: The logo no longer stays on screen when the start animation gets interrupted
- 🦺 Playlists: The next online episode plays by itself instead of waiting on pause
- 🦺 Playlists: A player you closed after Reopen episode stays closed, and the playlist button no longer covers the fullscreen button
- 🦺 Player: Long subtitle lines wrap beside the skip button instead of running under it
- 🦺 Navigation: Going back highlights the right entry in the bar again
- 🦺 Extensions: Closing the Link to AniList window while it saves no longer opens the title's page afterwards
- 🏗️ App: Large parts of the code are rewritten and sorted. Nothing should look or work differently because of it. If something does, please tell me on Discord

## 4.6.2 (versionCode 40602)

- 🎉 Player: Ambient light. In fullscreen, the black bars around the video glow in its colors. Choose Soft or Vivid under Settings → Playback → Picture
- It is off by default and uses more battery, Vivid the most
- 🎉 Player: The audio list shows every language your source has for the episode, with the source and resolution below it. Tap one and the video carries on at the same spot
- This needs an extension that names its languages. Medley 0.22.0 does, others can add it
- ⚡️ Player: The look of the subtitles is behind a button in the subtitle and audio window, so the window is smaller
- 🦺 Player: Switching the source, quality or language no longer leaves the video paused, and it also works after you left the anime page
- 🦺 Anime and manga pages: Fixed the dark strip over the banner in the New layout
- ⚡️ App updates: The app also notices when a release gets a corrected file under the same version number

## 4.6.1 (versionCode 40601)

🎄 **Merry Christmas, everyone!** It's snowing on your Home screen, and there's a small present in the snow. The rest of this update is less festive: mostly bug fixes, some of them straight from your reports on Discord.

- 🎉 Home: Merry Christmas! Snow falls once a day for a few seconds from December 21 to January 6 and stays on the bottom bar
  - It gets a bit higher every day and melts at the end. Turn it off with Winter on Home under Settings → Appearance → Screen
- 🎉 Home: From December 24 to January 6, a small present sits in the snow. Inside is a title from your list that you planned and never started
  - Shake it for hints, pull the ribbon and tear off the paper. Then open the title, swap it, or wrap a favorite for the person next to you. Your list doesn't change, and Winter on Home turns this off too
- 🎉 Player: Added a Video output setting for phones where the picture stays black. Try Simple or New renderer under Settings → Playback → Picture. This is a potential fix, it has not been confirmed on an affected phone yet
- 🎉 App language: Italian, Polish, Turkish, Indonesian, Vietnamese, Thai and Arabic are new, which makes 16 languages. Arabic text reads right to left, the layout stays as it is
- 🎉 Downloads: Pick the quality before you download episodes from an online source. The app remembers it for the next ones
- ⚡️ Player: Fewer buttons. Play and seek sit in the exact middle, previous and next episode are beside the X at the top left
  - Two buttons are left at the top right: one for subtitles and audio, one for everything else. Speed and quality moved in there
- ⚡️ Player: The video pauses when the screen turns off
- ⚡️ Player: The subtitle window says so when an episode has no subtitles to choose
- ⚡️ Player: Subtitles sit smaller and lower. Subtitles and audio are in one window. Size, height, delay and colors open with the Subtitle look button, and the subtitle stays visible while you change them
- ⚡️ Player: When a video fails, the player says what happened and lets you try again. Depending on the source you can also pick another quality or source
- ⚡️ Player: The change between the small player and fullscreen is cleaner, also when you turn a phone or tablet
- ⚡️ Lists: Importing a list or uploading your local lists sends far fewer requests to AniList. 200 titles should take around 8 minutes instead of almost an hour
- ⚡️ Home: Continue watching plays the episode you downloaded, also without a connection
- ⚡️ Home: New episodes are marked, Continue watching shows the time left, and tablets use the full width. Home no longer waits for AniList before it shows your saved lists
- ⚡️ My lists: Hold a title to edit its status, progress and score or to remove it
- ⚡️ Anime and manga pages: Add to list opens the choice of status right away
- ⚡️ Online streaming: The episode list shows how far you are in an episode you started
- ⚡️ Search: Best matches puts titles that contain your words before titles that only have them as another name
- ⚡️ Manga: New installs save your progress at the end of a chapter. If you already use the app, your setting stays as it is
- ⚡️ First start: The tour opens the marketplace for you and picks up where you left off until you have a source
- ⚡️ Error messages: Rewritten in plain words, and most now say what you can do next
- ⚡️ Pages: Discover, Manga, studio and staff pages reload when you pull down. Pages that failed offline load again once the network is back
- ⚡️ Backup: The file now includes your titles from TVmaze and your APK repos
- ⚡️ Settings: Forms with unsaved changes ask before you leave them
- ⚡️ Texts: Every text was reread, shortened where possible and updated in every language. The same thing now has the same name everywhere
- 🦺 AniList: Fixed uploading local lists or importing a list overwriting better entries, for example a higher progress. Only better or missing values are set now, on MyAnimeList too
  - 4.6.0 has this bug. If you uploaded or imported a list with it, please check your entries. The update can't bring back values that were already replaced
  - An upload you started in 4.6.0 that is still waiting when you update can still overwrite entries
- 🦺 AniList: Fixed watched episodes not reaching AniList. New installs save progress by default again. If you have it turned off, the app asks you once
- 🦺 AniList: Fixed a higher progress from another device being set back. Changes wait on your device while AniList turns requests away
- 🦺 Tracking: Progress for AniList, MyAnimeList, Trakt and SIMKL waits and is sent later when the service turns it away
- 🦺 My lists: Sorting by audience score works
- 🦺 My lists: Tabs and Stats count titles the same way, and a series is only grouped within its own list
- 🦺 Player: Fixed a new episode taking over the position of the last one, and your audio and subtitle choice not carrying over
- 🦺 Player: Picking another language changes the episode you're watching right away, not only the next one. Languages the episode doesn't have are marked
- 🦺 Player: Next episode skips episodes that are missing instead of stopping there
- 🦺 Player: Picture in picture fills its window, and unplugging your headphones pauses the video
- 🦺 Player: Continue no longer starts an episode after you have already left the page
- 🦺 Player: The time bar should no longer jump back after a seek, and the screen should no longer turn black between episodes
- 🦺 Player: The last picture of the old episode no longer shows before the next one starts
- 🦺 Player: Without a connection the player says so instead of suggesting another server
- 🦺 Online streaming: Fixed a different episode playing when the source doesn't have the one you picked. A source that hangs no longer blocks the others
- 🦺 Stream addons: Titles that aren't found under one ID are looked up under others, and the addon's own error message is shown
- 🦺 Torrents and debrid: Fixed an older start opening over the stream you picked after it, and season packs playing the wrong file
- 🦺 Torrents and debrid: In a torrent with several seasons, the second season no longer plays an episode of the first one, and a special no longer plays in place of the episode
- 🦺 Debrid: Torrents your service has to load first no longer give up after 90 seconds
- 🦺 Dropdown lists: Fixed long lists barely scrolling, and the first tap on an entry doing nothing while the keyboard was open
- 🦺 Extensions: Saving an extension's settings no longer asks whether to discard them
- 🦺 Extensions: An Aniyomi extension that hangs or crashes no longer takes the others down, and a failed update keeps the old version
- 🦺 Downloads: Episodes stopped by Android continue on their own and pause after three failed tries. Parts in different qualities no longer end up in one file
  - Unfinished downloads from 4.6.0 start over once after the update
- 🦺 Downloads: Fixed the progress bar staying near 0% until the download was finished
- 🦺 Home: Fixed Continue watching leaving out an anime that is set to Planning
- 🦺 Playlists: Titles you planned or paused can be picked too
- 🦺 Downloads: A downloaded episode and its stream now share one position
- 🦺 Downloads: Fixed 480p loading the biggest file when a source doesn't say how large its streams are
- 🦺 Downloads: The list and the header no longer count episodes that are still loading as saved
- 🦺 Torrent downloads: Fixed Only missing episodes picking the wrong season out of a batch, and a second pick replacing the first
  - One torrent that fails no longer holds up the others, and the list keeps moving after you swipe the app away and open it again
- 🦺 Notifications: Episodes that came out while the phone was off should now be announced, and moved episodes at their new time
- 🦺 Manga: Next chapter goes the right way when a source lists the newest chapter first
- 🦺 Manga: Sources with the same name, such as MANGA Plus, now say their language
- 🦺 Manga: Each manga keeps its own source and reader settings, and the reader is readable in light mode
- 🦺 Manga: The phone no longer stays sideways if you close the app while reading, and saved manga show their title and cover offline
- 🦺 Manga: Pages wait when AniList is busy instead of showing an error
- 🦺 Media server: One slow or broken series no longer keeps the whole library from loading
- 🦺 Media server and Nakama: A backup file or another device can no longer send your media server sign-in or your Nakama host password to a different address
- 🦺 Seanime account: If you use the app without AniList on two devices, progress on different titles is now kept from both. Before, the newer list replaced the other one. Update the app on every device, an older version next to it can bring deleted titles back
- 🦺 Backup: Merge now also adds the titles that only the backup has when you use the app without AniList. Before, they were left out without a word
- 🦺 Accounts: A network error no longer signs you out of SIMKL, and a wrong clock on your device no longer signs you out of your Seanime account
- 🦺 Anime and manga pages: Fixed the description staying open on the next title. In the New layout, Less now takes you back to the start of the text instead of leaving you further down the page
- 🦺 Anime and manga pages: Fixed a dark strip that could cover the top of the picture in the New layout until you scrolled
- 🦺 Covers: Fixed covers staying empty after turning the phone
- 🦺 Tablet: Turning the device keeps your chapter filter, the open description and an entry you are editing
- 🦺 App language: Your choice stays after a restart of the phone. On some devices it could go back to the system language

🎁 Thank you to everyone who sent in a bug this month. Every feature should work now. If you find one that doesn't, tell me on [Discord](https://discord.gg/dxJdj5Dqt9) or [open an issue](https://github.com/Lampe332/seanime-mobile/issues/new/choose), even if it's something small.

Happy holidays, and a good start into 2027! ❄️

## 4.6.0 (versionCode 40600)

- 🎉 New look: A second layout called New now sits next to Classic. Switch in Settings, UI, Layout. Classic without glass looks like it did in 4.5, so if you change nothing you will barely notice
  - Custom: Choose Classic or New for each of 14 parts, such as the navigation bar, page headers and the Home header. The player controls have no New version yet and stay greyed out
  - Navigation: A floating pill bar at the bottom, with a glass capsule that glides to the tab you tap, More included. It shrinks to a small pill while you scroll. On a tablet it becomes a floating side bar
  - Liquid Glass: Three levels, Off, Tinted for every device and Liquid for Android 13 and newer. More opens as a glass sheet, and glass headers fade softly where the page scrolls under them
  - Light and dark: Both modes cover every screen, with a single accent colour. Selected segments and chips show as light glass
  - Home and Anime page: The hero shows the big, sharp cover instead of a stretched banner
  - Anime page: A calm header with the sharp cover, sub and dub counts, studio, rankings and genres as chips, your progress with an edit button and one Continue button. The source sits in one place and the controls take less room
  - Light start: With Color set to Light the app now starts light, splash and intro included
  - Live preview: Settings, UI shows your real Home, anime page and lists in a small preview that follows every switch right away
  - Banner: Turn off the big background picture on anime and manga pages in Settings, UI, Anime page
  - Manga page: The same clear header as the anime page, with score, chapters and a labelled Downloads button
- 🎉 MyAnimeList: Sign in to MyAnimeList and use it as your list instead of AniList. Progress, scores and the list editor write to MAL
- 🎉 List import: Bring in a MAL XML export for anime or manga from Settings, Account. Exports from MyAnimeList, Shikimori (also for AniLabX users), Kitsu and others work
  - A preview shows what was found, what is unsure and what is missing before anything is written
  - Higher progress wins, a status only moves forward and your own scores stay
- 🎉 Lists: Group series puts all seasons, films and OVAs of a series on one card in My lists, with their progress and an average score. Turn it on in Settings, Appearance, Cards and episodes
- 🎉 Extensions: Browse an installed source straight from the extensions screen, with Popular and Latest for Aniyomi sources, and link a title to AniList
- 🎉 Manga extensions: Extensions built on Mihon's extensions-lib 1.6 and repos with an index.pb work
- 🎉 Settings: Keep the Android navigation bar visible, in Settings, Appearance, Screen
- 🎉 Online streaming: Stream addons such as AIOStreams list every stream of an episode in the addon's order, with its full name and description, and the player's stream menu shows the same texts
- 🎉 AniList: Save several accounts and switch between them with one tap, and sign out right from the top of the More menu
- 🎉 Covers: The season shows up even when the title does not name it
- 🎉 Covers: Every anime cover says what it is: the season counted along its earlier series (films and specials in between do not count), or MOV, SPC, OVA and MV
- 🎉 Player: Video decoding in Settings, Playback, Picture, with Auto, Compatible and Software. Phones with a MediaTek chip use Compatible by default, which fixes a black picture while the sound keeps playing
- ⚡️ Discover: One schedule instead of two. The Schedule tab is gone, and a line with today's new episodes opens the full schedule
- ⚡️ Tabs: Switching tabs no longer redraws pages you are not looking at, so it feels smoother on slower phones
- ⚡️ Covers: Every mark sits as a tab in its own corner, so nothing overlaps any more
- ⚡️ Covers: A running series shows your progress against the episodes out so far, like 8/10
- ⚡️ Covers: The progress line sits under the cover instead of on it
- ⚡️ Covers: Your own score stands under the cover next to the season
- ⚡️ Cards: Small cards on a phone use compact tabs and keep the full progress, and three cards fit across
- ⚡️ Home and Discover: Resume and spotlight cards show two across a phone with the picture on top
- ⚡️ Home: Aired recently shows the episode as a tab and when it aired under the title
- ⚡️ Home: The Search button is a rounded square as tall as its neighbours, tinted and framed in your accent colour
- ⚡️ Player: The settings sheet has a title and a close button, fits a landscape screen and stays open when you turn the phone
- ⚡️ Player: Subtitles sit lower in the small player and the bars hide while paused
- ⚡️ Stream addons: The next episode keeps the stream with the same name
- ⚡️ Cards: Cards in a row are now the same height, and chip rows fade out softly at the edges
- ⚡️ Downloads: An empty list shows a compact card, and on a tablet the page uses the full width
- ⚡️ Settings: The UI section is easier to read
- ⚡️ More: The More sheet opens more smoothly, and switching tabs feels smoother too
- ⚡️ Player: In fullscreen the close button sits top left, previous and next episode on the right
- ⚡️ Player: Turn a phone sideways while the page player runs and it goes fullscreen. Turn it back and the page player returns
- ⚡️ Player: On a landscape phone the settings menu opens as a side panel
- ⚡️ Player: The controls stay while paused, subtitles move up while the controls show, and the play and seek buttons stay readable on bright scenes
- ⚡️ Player: Showing and hiding the controls is smoother
- ⚡️ Anime page: Long episode lists show 10 episodes first with Show all, so characters and related titles are easy to reach
- ⚡️ Anime page: Hidden episodes say they are hidden to avoid spoilers, and character ages read 15+
- ⚡️ Settings: Every option lives in one place, technical terms get a short explanation, and the header folds while you scroll
- ⚡️ Lists: Stats and Your year count the same way, and Year, Stats and Random title have labels
- ⚡️ Empty pages say what to do, studio pages show that they are loading, and History shows titles and covers again
- ⚡️ Torrent search: Opens on Recommended, huge packs no longer come first, and the best match fits the season you are watching
- 🦺 Online streaming: Tapping an episode of a stream addon no longer plays the first link blindly; nothing plays until you pick a stream
- 🦺 Online streaming: Switching Sub/Dub, provider, server or quality keeps a paused stream paused
- 🦺 Online streaming: Switching to Dub when the dub lacks the episode keeps Sub and tells you, instead of jumping to episode 1
- 🦺 Online streaming: Retrying after a page gave up starts the provider fresh, and new episodes show without an hour's wait
- 🦺 Player: Hold for 2x reacts right away and stays on when your finger moves
- 🦺 Player: A stream that stops long before its end counts as an error instead of jumping to the next episode
- 🦺 Home and Discover: A failed list shows an error with Reload instead of staying empty
- 🦺 Home: The end of the page no longer hides behind a three-button navigation bar
- 🦺 App update: The release notes scroll wherever your finger starts, not only on the Download button
- 🦺 Settings search: With spoiler protection on, its options such as "Show the next episode" show up in search again
- 🦺 Player: The page player no longer starts an episode on its own
- 🦺 Player: A stream you close while it loads stays closed
- 🦺 Player: Subtitle and audio tracks reset when you switch episodes
- 🦺 Player: The subtitle button works again
- 🦺 Torrent streaming: Season packs find the episode file again
- 🦺 Progress: Update progress automatically is checked before every update, and other trackers only get updates while it is on. It now starts off
- 🦺 Navigation: Pages open at the top, Back returns to where you were, and the tab you came from stays highlighted
- 🦺 Light mode: The Liquid Glass tab bar is clear glass without a dark ring

## 4.5.1 (versionCode 40501)

- 🎉 Cards: Covers show the score (0-10) and the season in the top corners, Releasing and SUB/DUB along the bottom
  - SUB/DUB comes from the episode counts seen on anime pages and a public English dub list that the app loads once a day. Nothing about you is sent
- 🎉 Anime page: Shows how many sub and dub episodes the chosen source has
- 🎉 Local library: A big Download button next to "Not in your library" searches torrents for the whole season
- ⚡️ Spoilers: Titles of unwatched episodes show as grey bars instead of dimmed text. With pictures hidden, the Discover and Home banners and unwatched playlist pictures are blurred too
- ⚡️ Spoilers: The setting moved from Settings, App to Settings, Appearance
- ⚡️ Discover: The banner score uses 0-10 instead of percent
- ⚡️ Home: Search is a framed button on the far right
- ⚡️ Switches: Sub/Dub, Unread/All and the settings use the same round switch as the anime page. In German, "Synchro" reads "Dub"
- 🦺 Player: Grey bars no longer cover the video in fullscreen
- 🦺 Switches: They keep their rounded corners after the first tap
- 🦺 Local library: The download arrows were missing when no torrent provider was saved in settings. They show again

## 4.5.0 (versionCode 40500)

- 🎉 First run: A short tour helps you add a source and sign in to AniList. "Later" skips it, and the setup card stays until you are done
- 🎉 Marketplaces: "Add to app" links open the app and add the marketplace. If a link can't be loaded, the sheet says so
- 🎉 APK extensions: Use anime and manga sources from APK extensions. They are off by default. Turn them on in the extension settings and add your own repos
  - Anime sources work as online streaming providers. Manga sources open in the manga reader
  - Check for updates, source settings, seasons as search results and videos with separate audio are supported. Incompatible extensions are marked
  - APK extensions are programs by third parties and run with the app's permissions. Only add repos you trust
- 🎉 Source check: A "Does it work?" button tests a source before you install it. It sits in the marketplace sheet, the add-extension preview and the source picker
- 🎉 Stream addons: Add Stremio addons and use them as online streaming sources. Their torrents show up in the Torrents section on the Online page. They stay on this device and are not synced with your account
- 🎉 Media server: Emby works like Jellyfin. Pick the server type on the settings screen
- 🎉 Media server: Silo (beta) and Plex (beta) join the list. Plex signs in with a PIN and plays by direct play
- 🎉 Skip times: Intro, recap and outro times from IntroDB, for files without chapters. The switch "Skip times from IntroDB" is on by default
- 🎉 TMDB: Add your own TMDB read token under Settings, App. TMDB then fills in missing episode titles in the app language and IMDb ids
- 🎉 Tracking: A new Tracking services section in Settings. Connect SIMKL by device code and the player sends your progress live. Add your own MDBList key for a ratings line and your MDBList lists
- 🎉 Debrid: Offcloud is the fifth provider, next to TorBox, Real-Debrid, AllDebrid and Premiumize. To remove an Offcloud item, the app sends you to the Offcloud website
- 🎉 Languages: Korean is the ninth app language
- 🎉 Subtitles: How subtitles look can now also be set in Settings, Playback. Changes there show in the player and the other way round
- 🎉 Start animation: A short logo intro with sound plays while the app loads, so you land on a ready Home page. Tap to skip it. Turn the animation or its sound off under Settings, Appearance
- 🎉 Something small is hidden in the app. Keep your eyes open
- ⚡️ Player: Leaving fullscreen no longer hangs for a split second
- ⚡️ Pictures: Posters load in full resolution, and big cards without an episode picture use sharp series art instead of the stretched banner. This also covers the Discover spotlight and the episode rows
- ⚡️ Subtitles: Larger by default on phones, so they read about as easily as on a tablet. A size you chose stays
- ⚡️ Setup tour: Clearer steps for adding a marketplace and picking a source, plus a new step that shows how to start watching
- ⚡️ Online streaming: The source and server pickers now have labels
- 🦺 Network errors no longer close the app
- 🦺 Settings: With a hardware keyboard, Enter in the Debrid key field or a text setting keeps the focus there instead of jumping to Home in the side rail
- 🦺 Manga downloads: A chapter that could not be downloaded now shows as failed with Try again, instead of staying in the queue
- 🦺 Torrent player: An error shows once in the mini player instead of twice
- 🦺 Subtitles: Text subtitles use the app's own font, so spaces no longer go missing with some sources on some phones
- 🦺 Languages: The history line under each entry and the episode length on Continue watching cards now follow the app language instead of showing English
- 🦺 Torrent sheet: Tapping into the search field while the list moves no longer starts a video by accident
- 🦺 Manga reader: Pages no longer load a second time while you read

## 4.4.0 (versionCode 40400)

- 🎉 Settings: Every page has a new look with grouped cards, a short explanation under each setting and jump chips at the top. The marked tab stays right after a rotation or a sign-in
- 🎉 Settings: A search field above the list finds any setting by its name or explanation and jumps to its row, also when the row is inside a sheet. The sheet opens, scrolls to the row and lights it
- 🎉 Appearance: Pick one of six accent colors (violet stays the default) or your own from a color wheel or a #RRGGBB code. It changes everywhere at once, no restart needed
- 🎉 Appearance: AMOLED black turns the dark backgrounds fully black. It is kept per device
- 🎉 Appearance: Choose your banner from six pictures, one of your own photos, or none. The six pictures sync with your account, your own photo stays on this device
- 🎉 Appearance: Card size small, normal or large for every cover, kept per device
- 🎉 Appearance: "Scroll carousels automatically" (the feature banner too) and "Smaller episode cards" for Home
- 🎉 Your year: A review of a year from your lists. Pick a year to see the titles you finished, episodes, estimated watch time, top genres and studios, best rated, first and last title, busiest month, formats and manga. Open it from My lists or from the card on top of the stats page, also with the local guest list
  - Years are counted by completion date. Finished titles without one are left out, and the page says how many
  - "Share image" turns the summary into a picture for the share sheet. It names only titles that are neither private nor adult
- 🎉 Discover: "Because you watched ..." rows after Trending, built from AniList recommendations for the titles you finished last. Anything already on one of your lists is left out
- 🎉 App lock: Under Settings, App, your phone's own lock (fingerprint, face or screen PIN) covers the app at start and after more than a minute away. The app shows no content in the recent apps screen while it is on, and screen readers stay on the lock screen. If your phone has no screen lock, the setting says so
- 🎉 Player: Anime4K upscaling under Settings, Playback: Off, Fast or Quality. It is off by default and stays on this device. If the shaders can't be loaded, the episode plays without them
- 🎉 Profile: With an account, your profile picture is the same on all your devices. Without an account it stays on the device
- 🎉 Media server: Sign in to a Jellyfin server under Settings, Media server with its address, user and password. Its series are matched to AniList titles and show up in your library, and the library never waits for the server
  - The page shows the server's name, the number of series, what was matched and what was not. Long series lists show eight entries and a "Show all" button
  - The password is not kept, and the sign-in token goes into the phone's secure store. An address without https gets a warning
- 🎉 Media server: Tap a server episode to play it in the player. If the server does not answer, the player says so instead of "loading failed". It plays for titles that are not on your lists too. Server episodes carry a chip with the server's name, and file actions that only work for your own files are hidden for them
- 🎉 Media server: Text subtitles stored next to a server file are handed to the player
- 🎉 Media server: A switch reports playback to the server: start, position, pause, seek and stop. The episode counts as played by the same rule the app uses for AniList
- 🎉 Media server: Change match for a server series, from the entry menu, from the chip with the server's name or from the list of unmatched series. Pick another AniList title for the series or one season, say which AniList episode the server's first one is, mark it as belonging to nothing, or go back to the automatic match. The sheet fits beside the keyboard
- 🎉 Media server: A series you marked as belonging to nothing is listed under "Left out" on the settings page, which is always shown with its count, and a tap brings it back
- ⚡️ Edit sheet: Choosing Completed or Watching fills an empty completion or start date with today, like AniList's own editor, and both dates stay when you change the status
- ⚡️ Edit sheet: A start date after the completion date is marked and can't be saved
- ⚡️ Edit sheet: Closing it with unsaved changes asks first, so a stray tap no longer drops them
- ⚡️ Home: The banner fades softly into the page, the continue-watching card's shade reaches every edge, and the score badge on cards matches My lists
- ⚡️ Cards: Rows stop on a whole card, with an even peek of the next one
- ⚡️ Performance: Pages you left are no longer redrawn in the background, so typing and opening screens take less work
- ⚡️ Edit sheet and search: Both open without a hitch. Typing no longer redraws the whole page, the sheet fills in its fields right after it slides in, and the first search results come in a couple of rows at a time
- ⚡️ Anime page: Opens lighter. The parts below the screen wait and the first ten episode rows come first
- ⚡️ Discover and More menu: Open lighter. The More menu stays ready and only fades in and out
- ⚡️ Anime page: Switching between Library, Torrent, Debrid and Online is smooth. Tabs you opened stay ready, and Online keeps its episodes and chosen source
- ⚡️ Search: Sorting, filtering and typing swap the results in without a stutter
- ⚡️ My Lists, Discover and the pages in More: Open smoothly the first time after start. Their data loads quietly in the background, and Discover's rows come in one after another
- ⚡️ Manga page: The chapter list appears without a hitch
- ⚡️ Your year: Opens right away and counts in the background
- ⚡️ Translations: The new texts are translated into Spanish, French, Japanese, Brazilian Portuguese, Russian and Simplified Chinese
- 🦺 Player: Play on the last frame of a finished episode starts it again. Before, it did nothing until you seeked back
- 🦺 Edit sheet: Saving closes the sheet. If saving fails, it stays open with a note
- 🦺 Edit sheet: Score and progress take digits only and show the value that is saved. A score like 0.7 is no longer refused
- 🦺 Edit sheet: The local guest list says "On this device" instead of "AniList"
- 🦺 My Lists: An empty list in the local guest list says your titles stay on this device instead of pointing to AniList
- 🦺 Library: "Streaming titles in your anime lists" now follows the online streaming, torrent streaming and debrid switches. With all three off, only titles with files on this device show
- 🦺 Library: "Refresh the library automatically" works. When you come back to the app, it scans if files changed, at most every 10 minutes
- 🦺 Library: Scanner rules work like the original Seanime: matching rules by a regex on the full path, hydration rules for episode, AniDB episode and type. The settings check the rules and say what is wrong
- 🦺 Torrent streaming and debrid: A preferred resolution of "1080" now matches a "1080p" torrent
- 🦺 Settings: The status bar, preload mode, player for files and external player link stay on each device and no longer sync with your account
- 🦺 Nakama: A file without a chosen player app says so instead of opening an empty link
- 🦺 Tablets: Side sheets end above the navigation bar instead of running under it
- 🦺 Settings: Fresh installs start with the spoiler sub-switches and the manga unread count on
- 🦺 Online streaming: The big card of the current episode follows the spoiler settings like the episode list
- 🦺 Cards: On a small card, the progress pill shortens or hides instead of running under the score badge
- 🦺 Player: A player closed with X no longer starts the next episode
- 🦺 Player: Next and previous episode go to the nearest episode you have, so auto next also works when some episodes are missing
- 🦺 Player: A tap on the timeline seeks to where you tapped and keeps a playing video playing
- 🦺 More menu: One tap on the rail or bar closes it and switches, instead of needing a second tap
- 🦺 Navigation: The right tab stays lit after you sign in, and the side rail lights Discover while you search
- 🦺 Cards: Years stay readable, and titles break at × and / instead of being cut off
- 🦺 Tablets: Toasts sit at the bottom right above the mini player instead of over the page's tabs. Phones keep them on top
- 🏗️ Banner: The link field is gone, replaced by the pictures and your own photo. A link you saved before still shows

## 4.3.2 (versionCode 40302)

- 🎉 Search: Titles AniList doesn't have show up under "More sources" with a TVmaze label. Each one opens its own page, and you can watch it with online streams or torrents
  - Progress for these titles stays on your phone and is never sent to AniList
  - Add them to My shows, a row on Home and in My Lists
- 🎉 Player: Choose how far the buttons next to Play and double taps seek, under Settings, Playback, Seeking
- 🎉 Subtitles: Two larger sizes and a Bold option for styled and plain subtitles
- 🎉 Settings: Show the status bar (clock and battery) outside the player, under Settings, Appearance, Screen. The player always hides it
- 🎉 Links: AniList and MyAnimeList manga links open the manga page in the app
- 🎉 Anime page: The studio, the airing period with its seasons, AniList popularity and rating ranks and the genres show under the title
  - Tap the studio to see all of its anime, or tap a genre to search for it
- 🎉 Anime page: "About this anime" lists the main staff (original creator, director, series composition, character design, music) and up to 8 tags. Spoiler tags stay hidden until you tap "Show spoilers"
  - Tap a tag to search for it
- 🎉 People: Tap a staff member or a manga author to see their anime and manga with their role in each
- 🎉 Manga page: The publishing period, AniList popularity and rating ranks, genres, tags and authors show on the page
- 🎉 Manga page: "Related manga" lists prequels, sequels, side stories and more next to "Anime adaptations"
- 🎉 Share: Share a title with its AniList link from the "More" menu on the anime and manga page
- 🎉 My lists: "Random" opens a random title from the list you are looking at
- ⚡️ Performance: Home, Discover and Search scroll smoother
- ⚡️ Performance: The manga reader opens with far less stutter
- ⚡️ Performance: Covers, pictures and icons no longer stutter the first time they appear
- ⚡️ Performance: Less stutter in page and tab transitions, entry pages, the card menu, the Discover and Extensions tabs and search sorting
- ⚡️ Performance: During playback only the time and the progress bar redraw, and episode lists stay smooth while a source loads
- ⚡️ Performance: Your AniList lists are no longer downloaded again every time another screen opens them
- ⚡️ Performance: The app loads only your language at start, and card titles lay out faster
- ⚡️ Home: Missing Sequels shows its last result right away at app start instead of placeholders
- ⚡️ Connection: A failed request is retried once before you see an error
- ⚡️ Subtitles: Plain subtitles without a background box get an outline, so they stay readable on bright scenes
- ⚡️ Player: Quick double taps keep seeking, and more taps on the same side keep jumping
- ⚡️ Player: Closing the player is instant and the phone turns back right away
- ⚡️ Player: The track menu closes after you pick an audio or subtitle track
- ⚡️ Schedule: Several episodes of one show airing at the same time share one row
- ⚡️ Tablets: Entry pages get a wider left column, the schedule uses two columns in landscape, and the More menu dims the page behind it
- ⚡️ Relations: Badges show only the relation, and the format moves to the line under the title
- ⚡️ Upcoming titles: Titles without a start date say "Release date TBA" instead of only "Upcoming"
- ⚡️ About: Legal explains what the app sends: no analytics or tracking, only the anonymous daily usage count you can turn off
- 🦺 Online streaming: "Try all providers" no longer gives up on a provider that works
- 🦺 Online streaming: A provider that doesn't have the show says there are no episodes instead of showing a provider error
- 🦺 Notifications: Opening the app in the minutes before an episode notification was due no longer drops that notification
- 🦺 Online streaming and manga: An empty answer from a provider is not remembered anymore, so trying again asks the provider again
- 🦺 History: An entry without an episode number no longer says "Episode undefined"
- 🦺 Subtitles: "Off" turns subtitles off instead of picking the default track again
- 🦺 Subtitles: Plain SRT and WebVTT subtitles that stayed invisible on some videos now show
- 🦺 Player: Subtitles stay on screen with the "Cover" picture fit
- 🦺 Player: After leaving fullscreen, the small player stays in its place on the anime page instead of covering the top of the page
- 🦺 Schedule: Times use your app language's format, like Discover
- 🦺 Descriptions: Line breaks, paragraphs and lists are kept
- 🦺 Formats: Every AniList format has a readable name, like "Music" instead of "MUSIC"
- 🏗️ Player: The brightness and volume swipes are gone. Swiping on the video does nothing, and the volume button at the top still sets the player volume

## 4.3.1 (versionCode 40301)

- 🎉 Privacy: Once a day the app sends an anonymous usage count: a random ID and the app version, so we know how many people use it. It is not linked to an account or email, the IP address is not stored, and the server keeps only the day, a SHA-256 hash of the ID and the version. It is on by default and you can turn it off under Settings, App, Privacy
- 🎉 Entry: You can remove the start or completion date with the X beside it. AniList gets the cleared date too
- 🎉 Downloads: You can remove waiting or failed manga chapters from the queue, and "Clear queue" asks first
- ⚡️ Home: Customize Home tells you what each section shows and what it needs, such as a local library folder
- ⚡️ Home: Remove a section with one tap and undo it. "Restore default Home" asks first, and you can undo that too
- ⚡️ Home: Options can go back to Any, and the year field warns when a year is out of range
- ⚡️ Home: Customize Home shows one message per change instead of two. If a save fails, your old Home comes back
- ⚡️ Library: Load errors show up as errors, scan summaries can be closed during a search, and a hint appears when only the first 200 results are listed
- ⚡️ Search: An empty result explains that several genres must all match
- ⚡️ Player: Menu pages open at the top with the title and Back pinned, the sleep timer marks the minutes you picked, and the brightness and volume overlay shows an icon
- ⚡️ Player: The external player page and History show an error with "Try again" when loading fails
- ⚡️ Downloads: The torrent screen says whether you are seeding and who you share with right now, and has a clear "Stop seeding" button
- ⚡️ Playlists: Back steps back inside the editor and asks before it throws away a changed draft
- ⚡️ Account: A devices error explains the cause and offers "Try again", and security events read as plain rows
- ⚡️ Nakama: Reconnect tells you which setting is missing: off, no host or no passcode
- ⚡️ Touch targets and colors: Buttons in the reader, recent searches, settings and the player are easier to hit, and several fixed colors now follow your theme
- 🦺 Manga: Reading a manga from Downloads could lower your AniList progress and put finished titles back on "Reading". That no longer happens
- 🦺 AniList: Automatic progress updates never lower your progress and never set a completed title back to current, for manga and anime alike. Marks you set yourself can still change it
- 🦺 Manga: Continue reading opens the right page instead of page 1, and the next chapter is no longer marked as read right away
- 🦺 Library: "Delete from this device" now really deletes the file from your device, as the dialog always said. Before, it only removed the list entry and the next scan brought the file back
- 🦺 Library: Only files inside your library folders are deleted, never a whole folder. If a file can't be deleted, it stays in the list and you see an error
- 🦺 Downloads: Chapters and episodes taken over from the old server are now deleted together with their files, and a deleted old episode no longer comes back without its video
- 🦺 Downloads: A chapter you pause, delete or clear while its pages load is no longer started or saved anyway. Back on a manga's page returns to the manga overview
- 🦺 Manga: A page without an address offers "Retry" instead of an endless spinner, and short long-strip chapters count as read at their end
- 🦺 Manga: In long strip, Continue reading opens exactly the page you left instead of one or two pages earlier
- 🦺 Calendar: The week arrows move your chosen day into the new week, a day picked in the week takes its month along, and switching between week and month opens the view that holds your day
- 🦺 Entry: The lock-files switch flips back when saving fails
- 🦺 Search: "See all" for Trending movies keeps the released-only filter
- 🦺 Player: Back in fullscreen always reaches the player, a tap on the mini player returns you to where you were, and the skip and countdown buttons no longer crowd the size button
- 🦺 Player: The 80 percent progress update counts as sent only after it worked and is retried if it fails. Remaining time follows your setting
- 🦺 Player: Leaving fullscreen with the button no longer leaves the player sitting over the title, and the brightness and volume bars are fully visible and stay clear of Skip ending
- 🦺 Online streaming: "Retry source" starts a new attempt even with the same address, and previous and next step over gaps in the numbering
- 🦺 Settings: Backup Undo no longer offers a Merge that does nothing, and a failed safety backup restores nothing and promises no Undo
- 🦺 Settings: The storage hint no longer promises an automatic restart, and the diagnostic report no longer fills with "Queued message" lines
- 🦺 Account: The code-only and website switches follow a change you confirmed, even if refreshing the account info fails
- 🦺 Extensions: "Install all" reports the real count, such as "3 of 5 installed, 2 failed", and failed loads are listed instead of dropped. A repeated marketplace link selects its tab again, and text preferences can be emptied
- 🦺 Nakama: A dropped connection no longer plans two retries, and the sheet no longer promises watch parties or hosting
- 🦺 Home: Missing Sequels no longer stays empty after you sign in, and Aired recently shows the newest episodes first
- 🦺 Home: Each section can be on Home only once, with duplicates removed and the top one kept. Banners always sit at the top
- 🦺 Home: Carousel options take effect, including sorting and every manga status. An empty carousel says why and offers "Reset options", and empty or failed sections offer "Try again"
- 🦺 Home: Loading every section at once no longer runs into AniList's rate limit. List titles are translated, and a carousel without a name is named after its sorting
- 🦺 Home: Status titles such as Completed are translated on Home and in the library
- 🦺 Translations: Many texts that were missing or half translated now show in your language, including genre names, Filler and Unidentified, player menus, online stream messages, sort names and restore errors. All six languages are complete
- 🏗️ Home: Removed the "layout" option, since Android only shows rows, and the season option for manga carousels, which AniList doesn't support

## 4.3.0 (versionCode 40300)

- 🎉 Account: New switch "Edit on the website" under Settings > Account. Turn it on and you can unlock and change your synced settings at seanimemobile.com. It's off by default, and every unlock sends you an email
- 🎉 Settings: Copy or share a diagnostic report under Settings > Cache. Sign-ins, email addresses, links, file paths and your AniList name are left out
- 🎉 Settings: On Android 13 and newer you can also pick the app's language in Android's settings, and the two stay in step
- 🎉 Player: After an episode plays in another app, Seanime asks whether to mark it as watched
- ⚡️ Account: Security events name sign-ins, password resets, confirmed emails, signed-out sessions and website unlocks in plain words
- ⚡️ Account: A clear message when Start fresh has to wait 24 hours after a code sign-in or a password reset
- ⚡️ Account: A clear message when an action needs a fresh sign-in
- 🦺 Manga: Double-page mode loads pages again, and the pair is in the right order for left-to-right reading
- 🦺 Torrents: A batch numbered on across seasons (1 to 48) now plays the right file for a later season's episode
- 🦺 AniList: When AniList stops accepting your sign-in, your changes are kept instead of dropped. Sign in again and they are sent

## 4.2.0 (versionCode 40200)

- 🎉 Account: Optional account with email and password. It keeps your settings, playback positions, history, playlists, extensions and their keys in sync across your devices
- 🎉 Account: End-to-end encrypted. The key stays on your devices, so the server only stores data it can't read
- 🎉 Account: Device list with security events, removing a device and changing the encryption key for only the devices you keep
- 🎉 Account: Optional recovery code for when all your devices are gone at once, and a password reset by email
- 🎉 Account: Sign in with a 6-digit code from your email. Your data stays end-to-end encrypted unless you turn on code-only sign-in
- 🎉 Settings: The app now speaks eight languages: English, German, Spanish, Russian, Simplified Chinese, Brazilian Portuguese, French and Japanese. It follows the phone's language and can be changed under Settings
- 🎉 Tour: The setup tour now shows the account. After updating from 4.1.0 you see this one card once, not the whole tour again
- 🎉 Pull to refresh: Pull down on My lists, Updates, Schedule and History to load them again
- 🎉 Torrents: Downloads show their progress in the notification, with percent, speed and time left, and you get a notice when a download finishes or fails
- 🎉 Torrents: A loading stream shows what is happening: stage, loaded share, speed, peers and seeders, plus a hint when it waits for peers. With no seeders you can pick another torrent right away
- 🎉 Torrents: "Keep in library" in the player menu keeps the streamed torrent as a download instead of deleting it when the player closes
- 🎉 Torrents: "Preload next episode" now loads the next episode while you watch. It never slows the running stream and never uses mobile data
- 🎉 Torrents: Download and upload speed limits, a download queue and "Stop sharing when finished" under Settings > Torrents
- 🎉 Torrents: Pick single files of a batch before downloading, with the total size and your free space shown
- 🎉 Torrents: Copy the magnet link of any result with the copy button or a long press
- 🎉 Auto select: New option to prefer the larger file
- 🎉 Support: You can now support Seanime Mobile on Ko-fi from Settings > About and the More menu
- ⚡️ Torrents: Result cards show group, resolution, episode or batch, season, seeders and leechers with a health icon, codec, source, audio and subtitles. The app reads them from the release name when the provider leaves them out
- ⚡️ Torrents: "Best match" marks the torrent that auto select would pick, and the new sort "Largest" puts the biggest releases first
- ⚡️ Torrent search: Filters fold away, so the results come first
- ⚡️ Torrents: A finished download shows up in your library right away
- ⚡️ Torrents: A download that does not fit into your free storage is refused before it starts, with the numbers
- ⚡️ Navigation: The bottom bar now has five entries: Home, My Lists, Discover, Downloads and More. Search sits in More and as a button on Home and Discover. A bar you customized stays as it is; Settings > App > Reset navigation gives you the new one
- ⚡️ More: The menu starts with your AniList profile and your Seanime account
- ⚡️ More: While the panel is open, only More is highlighted in the bar and the tablet rail. Closing it highlights your page again
- ⚡️ Cast: The TV sheet keeps its height while it searches, connects and lists your TVs
- ⚡️ Filters: "Show all tags" looks the same in My lists and Search
- 🦺 App links: Fixed the launch link running again after the app restarted itself
- 🦺 Mini player: Fixed it covering the end of a page. Pages now scroll far enough to show their last row above it
- 🦺 Downloads: Fixed the storage line counting only episodes. Downloaded manga chapters count too
- 🦺 Updates: Fixed a failed load showing "No new episodes or chapters this week". The page now says what failed and offers Try again
- 🦺 Torrents: Fixed a download reporting an error when its file list took longer than 60 seconds. It keeps loading, and your file choice applies once the list arrives
- 🦺 Auto select: Fixed it taking a live-action series or a remake with the same title, such as the 2023 One Piece series for the anime. A year in the release name that doesn't fit the anime now rules the release out
- 🦺 Torrents: Fixed the Torrents tab counting paused and queued torrents as "Downloading". The list now has its own sections for downloading, waiting, stopped and done torrents
- 🦺 Auto select: Fixed it taking a movie release for an episode of a series, such as "One Piece - Movie 01" for episode 1. Movie releases now only count for anime that are movies
- 🦺 Extensions: Fixed the messages after installing, updating, removing, turning on or off an extension showing in English. They now use the app language and name the extension
- 🦺 Keyboard: Fixed the keyboard popping up with old search text on another page after a tap or a swipe. A search field now lets go when you leave its page or a sheet opens

## 4.1.0 — 17.11.2026 (versionCode 40100)

- 🎉 Settings: About now links to the Seanime Mobile Discord server
- 🎉 Settings: About has a Legal section with the imprint, a contact address and links to the privacy policy and imprint
- ⚡️ App: New icon, splash screen and logo
- ⚡️ Extensions: Adding a marketplace, repository or extension over http:// now shows a warning, since its code could be swapped on the way
- ⚡️ Nakama: The settings point out when the host address isn't https://, because the password and streams then go over the network unencrypted
- 🦺 Backup: Fixed a restore writing device-bound settings from the file, such as the updater's record of an already checked APK
- 🦺 Backup: Fixed passwords and keys in a hand-edited backup file reaching the settings
- 🦺 External player: Fixed a stream address or a title with `;` or `#` adding fields to a custom `intent://` link
- 🦺 Reader: Fixed "Reset page layout" leaving the zoom unchanged
- 🦺 Reader: Fixed the Original fit showing a small page with a black area above it
- 🦺 Manga: Fixed "Reload source" giving no hint why it can't be used
- 🦺 Anime: Fixed an empty "Filler and specials" sheet. It's called "Specials" now and only appears when it has something in it
- 🦺 Search: Fixed anime filters carrying over to the manga search
- 🦺 Search: Fixed releasing titles being labeled "Airing" or "Publishing" instead of "Releasing" like everywhere else
- 🦺 Playlists: Fixed the keyboard opening on the episode picker
- 🦺 Home: Fixed the keyboard staying open after editing a section's options

## 4.0.1 — 15.11.2026 (versionCode 40001)

- 🦺 Home: After signing in, Home shows the shows you're watching right away instead of only after "Refresh AniList"

## 4.0.0 — 15.11.2026 (versionCode 40000)

- 📝 BREAKING: Updating from 2.0.33: the updater in 2.0.33 refuses this version ("APK does not support this device"). Download `Seanime-Mobile-4.0.0.apk` and install it over the app; your data stays. From 3.0.0 the app updates itself as usual
- 🏗️ BREAKING: App: The built-in Seanime server is gone. The app now does everything itself, with no server running in the background
  - No longer available: plugins, filler marking, custom source lists, debrid downloads into a folder, tracking in external players, Nakama watch parties and cloud rooms, Discord status, searching other manga sources, local manga and the double-page reader view
  - The extension marketplace no longer lists plugins, the Manga settings no longer ask for a local folder, and the non-working built-in local manga source is gone
- 🎉 Backup: Back up and restore all app data in Settings → App → Backup
  - Save the file to a folder you pick, or share it
  - Restore shows what the file holds before anything changes, and "Undo last restore" brings the old state back
  - Tokens, passwords and keys never go into the file
- 🎉 AniList sync: The app keeps working when AniList is down or you are offline. Your changes wait on the phone and go out when AniList answers again
  - A small pill on Home and My lists shows how many are waiting, with "Send now"
- 🎉 Widget: "Continue watching" home screen widget, with a button in Settings → App to add it
- 🎉 Sign-in: After you copy your code on AniList, the app picks it up when you come back and offers Connect. Pasting by hand still works
- 🎉 Extensions: Marketplaces you added before can be added again with one tap
- 🎉 History: Menu → History lists what you watched and read, by day. Tap to continue, remove single entries or clear it; your AniList stays untouched
- 🎉 Incognito mode: Pauses the watch history and automatic progress updates. Progress you change yourself still syncs
- 🎉 Updates: Menu → Updates shows new episodes and chapters since your last visit
- 🎉 Notifications: Get notified when a manga on your list has a new chapter
- 🎉 Downloads: Download the next 1 to 3 episodes of the anime you are watching automatically (Wi-Fi only, off by default)
- 🎉 Downloads: Delete watched episodes automatically (off by default)
- 🎉 Cards: Long-press a card for quick actions: add to list, +1 episode or chapter, Continue reading
- 🎉 Search: Your recent searches show up under the empty search field
- 🎉 About: Tap the version number a few times for a small surprise
- ⚡️ App: Smaller download (about 71 MB instead of about 107 MB), less memory and less CPU while idle
- ⚡️ Home: Your lists show right after start instead of waiting for the server
- ⚡️ First start: One step: pick your language and go. Streaming and manga are on and can be changed in Settings
- ⚡️ Extensions: Adding a marketplace is simpler: paste the link, check the preview, add
- ⚡️ Downloads: Downloaded episodes, manga chapters and installed extensions from earlier versions are taken over on the first start
- ⚡️ Local account: Works fully without AniList; lists, progress and status stay on the device
- ⚡️ Home: Continue watching also shows anime you started without adding them to a list
- ⚡️ Extensions: Extensions check for updates and show a badge when one is available
- ⚡️ Online streaming: The online source is remembered per anime
- ⚡️ Lists: The "Add to list" button is clearer, with an icon and a label
- 🦺 Local account: "Upload local lists" after signing in to AniList works again
- 🦺 Schedule: No longer fails right after start when AniList rate-limits the app
- 🦺 Home: An anime no longer shows up twice in Continue watching
- 🦺 Search: The keyboard no longer pops up again on other screens after opening a result
- 🦺 Cast: "Stop casting" is reachable in landscape
- 🦺 Sheets: Sheets scroll on slow swipes, so lower filters like "Year" are reachable
- 🦺 Torrents: "Pick the best torrent" is remembered, single episodes are no longer labelled as batches, and "1 seeder" is spelled right
- 🦺 Manga: Previous/next chapter in the reader stays in the language and scanlator you are reading
- 🦺 Playlists: The playlist button no longer covers the mini player's close button
- 🦺 Lists: The Anime | Manga switch glides instead of jumping
- 🦺 Settings: An external player can be unselected again
- 🦺 Anime page: A library default source no longer opens an empty starting tab
- 🏗️ Settings: About and Settings show only the app version, no Seanime desktop version
- 🏗️ Settings: "Export library data" is gone; Backup replaces it
- 🏗️ Settings: Removed settings that had no effect: Secure mode, Fallback episode metadata, Back up AniList lists (auto-sync to the local account) and Legacy matching
- 🏗️ About: The donate link is gone

## 3.0.0 — 12.11.2026 (versionCode 31129)

- 📝 BREAKING: Android: Seanime Mobile now needs Android 7.0 or newer (before: Android 5.0). On older phones, stay on 2.0.33
- 📝 BREAKING: Settings: Preferences that 2.0.33 kept only inside the app's web view start from their defaults after the update; set them again where you changed them
  - Navigation bar order and hidden items, the remembered audio/subtitle track per anime, the subtitle style, the external player link, the playback and online-stream choices, torrent search providers, manga reader and calendar options
  - Without a streaming source installed, the setup tour shows once more
  - Your library, lists, server settings, extensions, the app language, touch feedback and new-episode notification settings stay
- 📝 BREAKING: Widget: If the "Upcoming anime" widget disappears from the home screen after the update, add it again
- 🏗️ BREAKING: Backup: Android no longer backs up the app's data, because it holds your AniList token and service keys. When you move to a new phone, set the app up again there (AniList sign-in, extensions, settings)
- 🏗️ BREAKING: Plugins: Plugins that change the app's page (DOM plugins, for example the dub badge) and plugin episode tabs no longer run; plugin tray buttons, actions and plugin windows still work
- 🎉 Player: Library, torrent and debrid episodes can keep playing in a box on their anime page: make the player small with the bottom-right button or Back, and it plays on above the episode list; on any other page it plays on in the mini player
- 🎉 Toasts: Tap a message to close it
- ⚡️ App: Rebuilt from the ground up as a native Android app (React Native and Expo) instead of a web page inside a web view
  - Every screen, list, menu and animation is now drawn by Android itself, keeping the 2.0.33 layout
  - The Seanime server still runs inside the app, as before
- ⚡️ App: Home and My lists scroll with fewer dropped frames, and the app comes back from the background faster
- ⚡️ Player: One player plays every episode, including AC3, DTS and TrueHD audio, ASS subtitles and all tracks of MKV files, and switches tracks without reloading
- ⚡️ Player: Back in fullscreen makes the player small instead of closing it, and the episode keeps playing without a pause; the mini player's × closes it
- ⚡️ Player: The mini player is a bar above the navigation bar with play/pause, close and a progress line (a card on tablets); tap it to go back to fullscreen
- ⚡️ Downloads: Episodes saved with 2.0.33 are taken over on the first start, with their subtitles, details and playback position
  - An episode that cannot be taken over shows as failed and can be downloaded again
- ⚡️ Layout: Pages start right below the top edge instead of under an empty strip, and the dark strip above the anime page is gone
- ⚡️ Layout: Every tab has the same compact head, and the schedule title matches the other pages
- ⚡️ Home: The gap after "Continue watching" matches the gaps between the other rows
- ⚡️ Buttons: Main buttons use a darker brand color, so their white label is easier to read
- ⚡️ Discover: The spotlight's shade darkens sooner, so the title stays readable on bright artwork
- ⚡️ Tablets: Downloads keep their rows at the width of the settings pane
- ⚡️ Tablets: The search field sits beside Anime | Manga on My lists and Search
- ⚡️ Tablets: On anime and manga pages, the left column stays in view while you scroll
- ⚡️ Updates: The updater only installs a new version when the download matches the checksum GitHub publishes for it
- ⚡️ Logs: The app's own log leaves out request bodies, sign-in headers and stream tokens
- 🦺 Player: Subtitle and audio track names no longer repeat the language, like "Chinese (Chinese - (China))"
- 🦺 Search: Sort chips now change the order of title search results, and the browse sorting is no longer changed by a chip picked while searching
- 🦺 Lists: The statistics show "N started · M planned", so they match the list count; before, AniList's count left out planned entries
- 🦺 Manga: MangaDex chapters load again
- 🏗️ App: The server no longer carries the web interface. The APK is still larger than 2.0.33 (about 107 MB instead of 70 MB)

## 2.0.33 — 01.11.2026 (versionCode 31128)

- 🎉 Home: On phones, the banner image from *Settings → Appearance* now shows behind the Home title
- ⚡️ Player: The subtitle style, caption style, delay and appearance pages of the player menu are translated and use touch-sized switches
- 🦺 Settings: The "Auto next" switch in Settings is now the same as the one in the player; before, it could show off while the next episode still played
- 🦺 Settings: With "Look for new versions" turned off, the update window no longer opens by itself
- 🦺 Settings: Short values on phones are no longer cut off
- 🦺 Settings: On tablets the list of areas stays in view while you scroll, and all ten fit on screen in landscape
- 🦺 Settings: On tablets in portrait, the hints in the open area are no longer hidden
- 🦺 Player: On tablets the settings menu keeps a gap to the screen edge, and long values like "English / Japanese" are no longer cut off
- 🦺 Debrid: A TorBox plan without API access now says so instead of reporting the key as not accepted
- 🏗️ Settings: Removed options that changed nothing in the app: the blurred background on anime pages, the banner on tablets, and the episode summary and file name switches on phones, where both are always hidden

## 2.0.32 — 01.11.2026 (versionCode 31127)

- ⚡️ Animations: Smoother, more consistent motion on phones, with press feedback on buttons and cards
- ⚡️ Animations: Tablet animations tuned for the larger screen
- ⚡️ Anime page: The cover flies from the list into the page, also on the first visit
- ⚡️ Tutorial: The setup tour is animated: the spotlight glides between steps, a pulsing ring shows where to tap, and the last step ends with a check mark and sparks
- 🦺 Tutorial: Pressing Back during the tour no longer leaves a dead overlay or ends the tour
- 🦺 Tutorial: Tour cards sit next to the button they point at instead of floating away or overlapping it
- 🦺 Images: Covers no longer flash in fully before fading in
- 🦺 Sheets: Opening one sheet from another no longer makes the page flash

## 2.0.31 — 31.10.2026 (versionCode 31126)

- 🎉 Cast: Play an episode on a TV in your Wi-Fi (DLNA, tested with LG webOS) with a remote in the player
  - The audio and subtitle tracks you picked go along, and switching them on the phone switches them on the TV
  - "Continue on this device" picks up where the TV is, and "Next episode" plays the next one on the TV
  - Google Cast (Google TV, Chromecast) is included without subtitles and is untested on a real device
- 🎉 Player: "Play in app player" plays episodes with AC3, DTS or TrueHD audio that the built-in player can't decode
- 🎉 Player: Picture fit with Fit, Zoom to fill and Stretch
- 🎉 Player: Sleep timer, and a 5-second countdown before the next episode that you can cancel
- 🎉 Player: Swipe up or down for brightness and volume, hold for 2× speed
- 🎉 Player: The audio and subtitle language you pick is remembered for each anime
- 🎉 Player: Lock screen and notification controls, with previous and next episode
- 🎉 Player: Picture-in-picture starts by itself when you leave a playing video, in the video's shape
- 🎉 Player: Switch audio tracks in MKV files from your library or a Nakama host
- 🎉 Player: Subtitles inside MP4 files are shown
- 🎉 Notifications: New-episode notifications for the anime you are watching
- 🎉 App: Launcher shortcuts, AniList and MyAnimeList links, and sharing text to the app opens a search
- 🎉 Torrents: The torrent sheet searches several providers at once and filters by language, 10-bit, 2160p, codec, source and size, with a search inside the results and sorting
- 🎉 Torrents: Auto-select profile in Settings → Torrents (release groups, languages, codecs, exclusions)
- 🎉 Debrid: Download a torrent through your debrid service from the torrent sheet
- 🎉 Downloads: "Download only on Wi-Fi", notifications when a download finishes or fails, and "Retry failed"
- 🎉 Downloads: Torrents ask before they start on mobile data
- 🎉 Offline player: Audio track menu, and the next downloaded episode plays after a short countdown
- 🎉 Manga: Pinch and double-tap to zoom, swipe to turn pages
- 🎉 Manga: Sort chapters, jump to a chapter, and an automatic single or double page on tablets
- 🎉 Nakama: The watch party chat is available on phones and tablets
- 🎉 Pull to refresh on Home, Discover, Schedule, My lists, Manga and Downloads
- 🎉 Feedback: Haptics for switches, jumps and errors, and a quiet sound when a download starts or an episode is marked as watched (Settings → App → Feedback)
- ⚡️ Animations: Fullscreen grows out of the player and shrinks back, sheets and menus open from where you tapped, tabs and the navigation highlight slide, and covers open into their page
- ⚡️ Animations: Settings, lists, search results and loading screens fade and slide in
- ⚡️ Nakama: The Nakama window is a sheet like the rest of the app
- ⚡️ Anime and manga pages: "More" opens a sheet, the episode menu offers "Mark as watched" and "File info", and the manga source has labelled fields
- ⚡️ Navigation: The menu is shorter. Sign out and the navigation options moved to Settings → App
- ⚡️ Player: Rarely used options moved to "Advanced" in the player settings, and the volume slider no longer covers the other buttons
- ⚡️ Tablets: Header buttons show a short label, and the schedule uses the full width
- ⚡️ Torrents: Duplicate results are gone, unknown seeders are marked, and a slow provider no longer holds up the others
- ⚡️ Language: The player, menus, error messages, Nakama and manga screens follow the app language
- ⚡️ App: Back on Home moves the app to the background instead of closing it
- 🦺 Nakama: A host's shared library no longer hides your streaming and AniList entries
- 🦺 Player: MKV files with their tracks at the end of the file show their subtitles and audio tracks again
- 🦺 Player: Long subtitle lines show up after seeking, and WebVTT subtitles in MKV and WebM files work
- 🦺 Player: HEVC episodes no longer fail after a few episodes in a row
- 🦺 Player: Opening an anime page no longer starts playing by itself
- 🦺 Player: Back in fullscreen closes an open menu first, then fullscreen
- 🦺 Online streaming: An episode paused on the page no longer reloads after 20 seconds and gets stuck on "Loading stream"
- 🦺 Anime and manga pages: Without a connection the page shows an error with "Try again" instead of going back to Home
- 🦺 App: A crashed web view reloads the page instead of closing the app
- 🦺 App: Plugging in a keyboard or changing dark mode or font size no longer reloads the app
- 🦺 App: Taps on a notification, the widget or a shortcut open in the running app instead of a second copy
- 🦺 Widget: The widget keeps its list when the app's server is not running
- 🦺 Manga: A provider that lists a title twice shows the entry with the most chapters
- 🦺 Android profiles: Switching profiles frees the app's local server port
- ⬆️ Updated dependencies
  - Added the FFmpeg audio decoder and the Google Cast framework

## 2.0.30 — 25.10.2026 (versionCode 31125)

- ⚡️ Performance: Cover lists scroll more smoothly because cards no longer each get their own GPU layer
- ⚡️ Offline: The offline screens read the download list once per refresh instead of several times per episode
- 🦺 Navigation: The bottom bar no longer goes missing when the page reloads while the app is still starting
- 🦺 Wide phones: A phone in landscape with the smallest display size keeps the phone layout instead of a desktop sidebar, a clipped Home header and desktop plugin widgets
- 🦺 Player: Wide phones keep the phone player controls
- 🦺 Player: An episode you left after 90 % starts from the beginning instead of a few seconds before the end
- 🦺 Player: The next episode only starts by itself for the anime you are watching
- 🦺 Player: Audio and subtitle tracks named in Portuguese or Spanish count for your preferred language
- 🦺 Player: The controls hide again after you reopen the player
- 🦺 Player: Uploading a subtitle file in an unsupported format shows an error
- 🦺 Library: "Title (Z-A)" sorts from Z to A
- 🦺 Extensions: A value typed into one extension's preferences no longer shows up in another extension
- 🦺 Plugins: A plugin's tray width can no longer run code in the app
- 🦺 AniList: Signing in no longer ends with "Invalid token" when the connection drops during login
- 🦺 Connection: Reconnecting to the app's server no longer closes the new connection again
- 🦺 Anime: Opening a second anime no longer shows the first one's metadata settings
- 🦺 Downloads: Torrent and debrid links open the Downloads tab instead of an empty page
- 🦺 Nakama: The watch party chat no longer starts with 5 unread messages
- 🦺 First start: Phones without the all-files access screen no longer crash on the first start
- 🦺 Settings: Deleting something in the danger zone no longer leaves a loading screen on top
- 🦺 Language: File import and export messages and the "download started" message follow the app language
- 🏗️ App: About 78,000 lines of unused code are gone, most of it desktop screens the app never showed

## 2.0.29 — 23.10.2026 (versionCode 31124)

- 🦺 Foldables: Opening or closing a foldable switches between the phone and the tablet layout instead of keeping the layout the app started with; while a video plays, the switch waits until you pause it

## 2.0.28 — 23.10.2026 (versionCode 31123)

- 🎉 Tablets: The app picks its layout from the screen when it starts: the tablet layout (navigation rail, two-pane settings, side sheets) on tablets, the phone layout on phones
- 🏗️ Tablets: One APK for phones and tablets; there is no separate tablet APK any more

## 2.0.27 — 23.10.2026 (versionCode 31122)

- 🦺 Tablets: Manga pages show "Continue reading" with the next chapter again in landscape

## 2.0.26 — 23.10.2026 (versionCode 31121)

- 🦺 Home: Anime and manga carousels added in Customize Home show the top-rated titles until you name them, instead of "missing some required options"
- 🦺 Home: The local anime library section shows your local anime as rows (or a short note when there are none) instead of the desktop filter bar
- 🦺 Home: Manga lists on tablets use normal-sized covers instead of two covers filling the screen
- ⚡️ Home: Every list on Home (My Lists, manga, the local library) is one swipeable row, so long lists no longer make Home endless
- ⚡️ Home: Local library numbers sit under a heading in one group; the Discover banner shows its title's picture; a centered title without text no longer leaves a gap
- ⚡️ Home: Customize Home says when a section needs a text or only shows as the first section
- ⚡️ Tablets: Upcoming episodes sit side by side and cover grids outside Home use tablet-sized covers

## 2.0.25 — 23.10.2026 (versionCode 31120)

- ⚡️ Home: Customize Home uses normal headings instead of small capitals and shows the sections as one group of rows
- ⚡️ Playlists: The playlists window looks like the app's other sheets: as tall as its content, a round close button and a rounded main button
- ⚡️ Messages: Notifications use the app's dark surface with a coloured icon instead of a green, red or blue block
- ⚡️ Tablets: Playlists open from the right like the other sheets

## 2.0.24 — 23.10.2026 (versionCode 31119)

- ⚡️ Plugins: The plugin list looks like the app's other sheets: as tall as its plugins, the app's search field, the plugins as one group of rows and round pin buttons
- ⚡️ Plugins: A plugin's window fits its content and the app: one scroll instead of a box scrolling inside the window, cards and fields in the app's style, no line under the title
- ⚡️ Tablets: The plugin list and plugin windows open beside the navigation rail, next to the plugin button

## 2.0.22 — 23.10.2026 (versionCode 31117)

- ⚡️ Tablets: One smooth background tint from the top of the screen on every screen, without visible steps
- ⚡️ Tablets: The layout follows the tablet's width instead of its orientation, so small, 4:3 and large tablets and split-screen windows each get the layout they have room for
- ⚡️ Tablets: The plugin button sits at the foot of the navigation rail and the empty bar above each screen is gone
- ⚡️ Tablets: Bigger covers in grids and rows
- ⚡️ Manga: Long-strip reading on tablets shows the pages in a readable column instead of squeezing each page to the screen's height
- 🦺 Manga: The manga downloads button no longer sticks out over the page and the reader on tablets
- 🦺 Manga: No empty gap between the title and the reading progress on tablets

## 2.0.21 — 23.10.2026 (versionCode 31116)

- ⚡️ Tablets: The tablet edition is laid out for a tablet in landscape and portrait
  - A navigation rail on the left with the app's mark replaces the bottom bar; the menu opens beside it
  - Settings show the list of areas and the open area side by side
  - Anime and manga pages put the cover, progress and actions on the left and episodes or chapters on the right; characters, relations and recommendations run across the page underneath
  - The calendar shows its days in two columns, Extensions its kinds side by side
  - Sheets open from the right in landscape; dialogs and tab switches keep phone proportions instead of the full tablet width
  - The rail stays in place while a sheet is open, so the page beside it does not jump

## 2.0.19 — 23.10.2026 (versionCode 31114)

- 🎉 Tablets: A tablet edition (`Seanime-Mobile-Tablet-X.Y.Z.apk`) shows the phone app on tablets: the same screens, bottom bar, sheets and player instead of the desktop layout, in landscape and portrait; the bar and the menu keep phone proportions in the middle of the screen
- 🏗️ Updates: Each edition only installs updates made for it (phone or tablet APK)

## 2.0.17 — 23.10.2026 (versionCode 31112)

- 🦺 Messages: A message that shows up where you last touched (like over the player) no longer stays until the next tap
- ⚡️ Nakama: An open anime page shows the host's episodes as soon as the host connects; its messages in your language
- 🦺 Nakama: A host address typed without http:// (like 192.168.1.20:43211) connects
- 🦺 Nakama: Changing the host address or passcode connects to the new host right away, also while the app still tries the previous one; "Connect again" starts over instead of failing
- 🦺 Nakama: A host that was switched off is found again by itself (once a minute); a host gone to sleep no longer holds the library for two minutes, after one short wait the phone's own library shows; playing from a host that doesn't answer says so in plain words and no longer leaves the loading circle

## 2.0.12 — 23.10.2026 (versionCode 31107)

- 🎉 Anime pages: Choose under More → Tabs which streaming tabs (Torrent, Debrid, Online) your phone shows
- ⚡️ Nakama: The settings say what it is for (streaming from your PC or home server), show whether the phone reached the host, and a tap connects again
- 🦺 Nakama: With the host's library on, anime downloaded to the phone stay in the library and play from the phone

## 2.0.10 — 22.10.2026 (versionCode 31105)

- 🎉 Torrents: Stream episodes from torrents in the app's own player, picked from a phone torrent search (provider, episode or title, resolution, whole seasons, best releases)
- 🎉 Torrents: Download torrents into the library folder with the app's own torrent client, also only the episodes you are missing from a season; downloads go on in the background and after the app was closed
- 🎉 Downloads: A Torrents tab with progress, pause and resume, and removing a torrent with or without its files
- 🎉 Debrid: Stream torrents through TorBox, Real-Debrid, AllDebrid or Premiumize
- 🎉 Settings: A "Torrents & debrid" section for the torrent provider, torrent streaming, download limits and the debrid service, which reports a key it cannot use
- 🎉 Extensions: Torrent providers can be installed from the marketplace and appear with the other sources

## 2.0.0 — 22.10.2026 (versionCode 31095)

- 🏗️ Release: Public release of every change since 1.8.4, listed below from 1.8.6 to 1.9.43

## 1.9.43 — 22.10.2026 (versionCode 31094)

- 🦺 Plugins: Fixed unchecked checkboxes in plugin windows being nearly invisible on the dark sheet
- 🦺 Downloads: Fixed sizes breaking between the number and the unit on narrow cards

## 1.9.42 — 22.10.2026 (versionCode 31093)

- 🦺 Extensions: Fixed the Marketplace+ plugin's desktop filter bar breaking the phone extensions screen with a white author field over the other controls

## 1.9.41 — 22.10.2026 (versionCode 31092)

- 🎉 Library: Browse the library's folders and files on phones, with each file's anime and state, filters for files without an anime, ignored or not locked, and per-file match, unmatch, lock, ignore and delete
- ⚡️ Library: Scanning, unmatched files, hidden anime, ignored files and the jobs on all files are phone sheets behind one "Local library" action on Home; files waiting for an anime show as rows under the header
- ⚡️ Library: Scan progress and the folder watcher show above the bottom bar instead of covering it
- ⚡️ Scan summaries: Phone screen with the newest scan, older scans in a picker, the files without an anime and the anime found, each file's parsed name and scanner notes
- ⚡️ Anime: "More" on the anime page is a phone sheet with AniList, AniDB and MyAnimeList, filler and specials, unmatching or deleting picked files and plugin actions
- ⚡️ Cards: The long-press preview is a phone sheet with the cover, facts, list state, synopsis, trailer and a way to the page
- ⚡️ External player: Phone screen with the downloaded episodes and a sheet to mark the tracked episode as watched
- ⚡️ Custom sources: Phone screen with the source, Anime / Manga, title search, cover grid and pages
- ⚡️ Errors: Error and empty states, the missing-page screen and the playground's screen-size note use the phone design
- 🦺 Cards: Long-press menus open as an action sheet above the bottom bar instead of being cut off at the screen edge
- 🦺 Navigation: The menu's "Customize navigation" and "Reset navigation" rows and the edit mode follow the app language instead of always being German
- 🦺 Issue recorder: Its panel sits above the bottom bar instead of beside a desktop sidebar that phones don't have

## 1.9.39 — 22.10.2026 (versionCode 31090)

- 🦺 Settings: Changing "Load anime pages ahead" or turning custom colours off keeps the open settings area instead of jumping back to the list
- 🦺 Settings: The cache-only switch turns off on its own once AniList answers again, as the server does, instead of staying on

## 1.9.38 — 22.10.2026 (versionCode 31089)

- 🎉 Player: Subtitles can be translated from the phone player menu (Google works without a key)
- ⚡️ Player: Back closes the built-in player on phones instead of shrinking it to a mini player that keeps playing

## 1.9.37 — 21.10.2026 (versionCode 31088)

- 🎉 Settings: New phone settings screen: each area opens in place, every change is saved at once without a Save button, and Back closes sheets and pages first
- 🎉 Playback: Episodes from your local library play in the app's built-in player
- 🎉 Playback: One-tap external player presets for VLC, MX Player, mpv and Just Player
- 🎉 Library: Library folders and the local manga folder can be picked with Android's folder picker
- 🎉 Player: The phone player menu has the libass renderer, the subtitle blacklist and skip patterns
- 🎉 Settings: The current server log can be saved as a file through Android's Save dialog
- ⚡️ Settings: Settings for programs the app cannot run (desktop players, transcoding, Discord, sidebar, keyboard shortcuts, server notifications, Nakama hosting) no longer show on Android
- ⚡️ Settings: Background and banner images take an https link
- ⚡️ Settings: Deleting logs and clearing caches ask first; developer tools are folded away under "Developer"
- 🦺 Settings: Saving the appearance settings no longer stores default values in fields you did not touch
- 🦺 Settings: "Export local file data" saves the file on Android instead of doing nothing
- 🦺 Settings: "Apply to this client" appears when only the desktop custom CSS differs
- 🦺 Settings: Back closes the settings drawer on tablets instead of leaving the page
- 🦺 Player: The 1.0s subtitle delay preset shows as chosen
- 🦺 Navigation: The "Reset navigation" dialog follows the app language
- 🦺 App: Pages no longer send failing auto-downloader requests on Android

## 1.9.36 — 21.10.2026 (versionCode 31087)

- ⚡️ My lists, Discover, Search: Switching tabs on the phone is quicker, because a card's long-press menu is only built when the card is touched

## 1.9.35 — 21.10.2026 (versionCode 31086)

- ⚡️ My lists: Searching and filtering stay fast on the phone after scrolling far into a long list
- ⚡️ Discover: Switching genres and tabs on the phone is quicker and no longer reloads rows loaded in the last 5 minutes
- ⚡️ Search: Long result lists on the phone use far less memory while scrolling
- 🦺 Search: Back from a title deep in the results returns to the same covers on the phone

## 1.9.34 — 21.10.2026 (versionCode 31085)

- 🦺 Discover: When AniList can't load a chosen genre on the phone, the genre chips stay visible, so "All" is one tap away

## 1.9.33 — 21.10.2026 (versionCode 31084)

- 🎉 Lists: Covers on the phone's My lists, Discover and Search tabs open a menu on long press with preview, continue watching (My lists), add to playlist and plugin actions
- 🎉 Lists: My lists on the phone searches titles as you type and refreshes your AniList lists from its header
- 🎉 Discover: Rows on the phone's Discover tab have "See all", which opens Search with the matching filters
- 🎉 Search: Filters on the phone's Search tab show as chips that can be removed one by one, and more results load as you scroll
- ⚡️ Lists: Redesigned the phone My lists tab like Home and Manga: Anime, Manga and Stats as tabs, list statuses with counts, covers with progress, new episodes and next airing, all filters and sorting in one sheet, stats as facts and bars
- ⚡️ Discover: Redesigned the phone Discover tab like Home: a swipeable spotlight, one genre row, rows for trending, aired recently, this and last season, missed sequels, coming soon and movies, a day-by-day schedule and manga, manhwa and manhua
- ⚡️ Search: Redesigned the phone Search tab: search field, Anime and Manga, sort chips, all filters in one sheet, covers with your list status
- ⚡️ Lists, Discover, Search: German texts, loading, empty and error states with "Try again" on the phone
- 🦺 Lists: "Title (Z-A)" sorts from Z to A instead of A to Z
- 🦺 Search: The minimum score filter now works for anime on the phone
- 🦺 Search: Opening Search from another link while it is already open applies the new filters on the phone

## 1.9.32 — 21.10.2026 (versionCode 31083)

- 🦺 Tutorial: The setup tour's hint no longer covers the title of the repository sheet on the phone

## 1.9.31 — 21.10.2026 (versionCode 31082)

- 🎉 Extensions: Each type on the phone's Installed tab has an "Add" action that opens the marketplace on that type
- 🎉 Extensions: The setup tour can be started from the Extensions tab's ⋮ menu
- ⚡️ Extensions: Online streaming and Manga stay on the phone's Installed tab when no source is installed, saying what is missing with a button to find one
- ⚡️ Extensions: The phone marketplace shows four extensions per type with "Show all", so large repositories stay browsable; extensions in the app language come first
- ⚡️ Extensions: A type a repository has nothing of says so in the phone marketplace, with a way to change the repository
- ⚡️ Tutorial: The setup tour names the buttons of the new Extensions tab, is available in German and has larger buttons on the phone

## 1.9.30 — 21.10.2026 (versionCode 31081)

- ⚡️ Extensions: A repository on GitHub is named by its owner and repository in the phone marketplace
- ⚡️ Extensions: Long repositories scroll more smoothly in the phone marketplace
- 🦺 Extensions: The manifest link in an extension's sheet is shown on its own line instead of a ragged right-aligned block

## 1.9.29 — 21.10.2026 (versionCode 31080)

- ⚡️ Extensions: Redesigned the phone Extensions tab like Home and Manga: a quiet title with icon actions, Installed and Marketplace as tabs, updates and extensions that need attention first, then streaming, manga, plugins, custom sources and disabled extensions as lists
- ⚡️ Extensions: Each extension on the phone opens one sheet with all of its actions (update with its changes, preferences, check for updates, reload, code, documentation, website, turn on/off, uninstall with a confirmation) instead of small icons spread over the card
- ⚡️ Extensions: Plugin permission requests and load errors are explained in the extension's sheet on the phone, with the requested rights and the error details
- ⚡️ Extensions: Checking for updates on the phone keeps the list on screen and says how many updates were found; "Update all" reports when it is done
- ⚡️ Extensions: Redesigned the phone marketplace with the repository and its change action on top, type chips with counts, search and language, and one install button per extension
- ⚡️ Extensions: Adding extensions from a link or a repository and changing the repository open as phone sheets with a paste button; preferences open as a sheet too
- ⚡️ Extensions: German texts for the phone Extensions tab
- ⚡️ Extensions: Extensions without an image icon show their first letter instead of an empty placeholder

## 1.9.28 — 21.10.2026 (versionCode 31079)

- 🦺 Manga: Closing the filter sheet on the phone Manga tab puts the focus back on the filter button, so TalkBack continues where it was

## 1.9.27 — 21.10.2026 (versionCode 31078)

- 🎉 Manga: The phone Manga tab starts with "Continue reading": manga you are reading, with their chapter progress and new chapters, open the reader where the manga page would continue
- 🎉 Manga: Completed and Dropped manga appear on the phone Manga tab, next to Reading, Planning and Paused as tabs with counts
- 🎉 Manga: The library sorting can be changed from the phone Manga tab
- ⚡️ Manga: Redesigned the phone Manga tab like Home and Downloads: a quiet title with search, source refresh and filter actions, a cover grid with chapter progress and a calm new-chapter badge, and fewer, wider cards with a large system font
- ⚡️ Manga: Genres, "only new chapters" and the new-chapter badges moved into one filter sheet on phones
- ⚡️ Manga: Loading, empty and error states on the phone Manga tab keep the page; an error offers to try again or read downloaded chapters instead of jumping back to Home
- ⚡️ Manga: The source refresh opens as a phone sheet with German texts
- ⚡️ Manga: Relations and recommendations on the manga page use Home's section headings and German labels

## 1.9.26 — 21.10.2026 (versionCode 31077)

- ⚡️ Calendar: "All anime" shows how many episodes air on each day in the month grid and the day strip

## 1.9.25 — 21.10.2026 (versionCode 31076)

- 🎉 Calendar: A week view lists the episodes of the next 7 days on the phone
- ⚡️ Calendar: Redesigned the phone calendar with filters in a bottom sheet, a cleaner month grid and German date names
- 🦺 Calendar: "All anime" now shows upcoming episodes for today and future days instead of only already aired ones or an error

## 1.9.24 — 21.10.2026 (versionCode 31075)

- 🦺 Tutorial: The Manga tab in the last step can be tapped again, followed by a step to install a manga source
- 🦺 Navigation: The bottom bar comes back after the repository dialog closes, instead of staying hidden until another menu is opened

## 1.9.23 — 21.10.2026 (versionCode 31074)

- ⚡️ AniList: Redesigned the login as a bottom sheet with two clear steps, a paste button and German texts

## 1.9.22 — 21.10.2026 (versionCode 31073)

- ⚡️ First start: Redesigned setup as a single screen with language, online streaming and manga
- 🏗️ First start: Removed the anime library folder step, which could not be used on a phone

## 1.9.21 — 20.10.2026 (versionCode 31072)

- 🦺 Downloads: The cover grid now really switches to two wider cards with a large system font (1.9.20 did not take effect on the phone).

## 1.9.20 — 20.10.2026 (versionCode 31071)

- 🦺 Downloads: With a large system font the cover grid shows two wider cards instead of three cramped ones.

## 1.9.19 — 20.10.2026 (versionCode 31070)

- ⚡️ Downloads: Paused and failed downloads keep showing how far they got.
- ⚡️ Downloads: "Continue offline" and the resume button skip episodes that were only opened for a few seconds.
- 🦺 Downloads: Fixed the last finished manga chapter sometimes not appearing until the app was reopened.
- 🦺 Downloads: Fixed the Back button leaving the "Delete chapter" sheet open while going back to the manga list.
- 🦺 Downloads: Fixed selection mode staying active after switching tabs, and the "Active" filter turning itself back on.
- 🦺 Downloads: Fixed the Downloads list and "On this phone" sometimes staying empty right after starting the app.
- 🦺 Anime: "On this phone" shows queued, preparing and failed episodes with the right status.

## 1.9.18 — 20.10.2026 (versionCode 31069)

- 🦺 Downloads: Fixed the item count overlapping the Anime / Manga switch and the black band above the Downloads title.

## 1.9.17 — 20.10.2026 (versionCode 31068)

- 🎉 Downloads: Episodes you started offline appear in a "Continue offline" row and play from where you stopped.
- ⚡️ Downloads: Redesigned the Downloads tab like Home and the anime and manga pages: running downloads come first with progress and pause / resume, a cover grid with filter counts, and anime and manga pages with one resume / watch action, quiet episode and chapter rows and phone sheets for deleting.
- ⚡️ Downloads: The Downloads tab and the anime page's "On this phone" list only check for progress while a download is running, instead of every one or two seconds.

## 1.9.16 — 20.10.2026 (versionCode 31067)

- 🎉 Player: The picture-in-picture window has back 10 s, play/pause and forward 10 s buttons; the play/pause icon follows the video.
- 🎉 Player: Phones can pick the default subtitle and audio language (Japanese, German, English) in the player settings.
- 🎉 Anime: Episodes downloaded to the phone appear under Local library on the anime page and play offline from there.
- 🎉 Home: Filter for Currently watching can narrow the list by genre.
- 🎉 Manga: The phone reader has a page slider, tap-the-middle to show or hide the controls, and new settings: keep the screen on, background (black / gray / white), brightness, and hiding the controls while scrolling down.
- ⚡️ Player: Redesigned the player settings on phones: grouped into Playback, Language & subtitles and Display, Auto play / Auto next / Skip OP/ED switch directly in the list, and Back returns to the overview from a sub page.
- ⚡️ Manga: Redesigned the manga page like the anime page: compact header with progress, AniList edit and the start / continue / resume reading button, grouped source options, Online reading / Downloaded tabs, Unread / All switch, a chapter list with download buttons, plugin actions and the menu as a compact row of icon buttons, the top bar Downloads shortcut opening the Downloads tab on Manga, and the anime page's manual match sheet.
- ⚡️ Manga: Redesigned the reader settings on phones as a grouped sheet (Reading, Page, Display) with segmented choices, zoom and width steppers and switches; options that only apply to the current mode appear only then; the reader bar uses equal round buttons with the chapter between its arrows.
- ⚡️ Anime: The audio toggle reads Sub / Dub.
- ⚡️ Anime: Redesigned Manual match (title pre-filled, one search row, large results), the stream cache sheet and the download episodes sheet.
- ⚡️ Player: Quality, audio and subtitle menus use the phone sheet; Skip opening / ending is a solid button at the bottom right.
- ⚡️ Menu: Sign out always sits at the bottom of the menu, away from everyday entries.
- ⚡️ Plugins: The plugin button uses a clear puzzle icon, the plugin list explains pinning, and opening it no longer highlights the close button.
- ⚡️ Anime: Plugin actions on the anime page appear as one row of round icon buttons, keeping each plugin's own icon.
- ⚡️ Home: Carousels are swiped without desktop arrows and use the same card size as Currently watching.
- ⚡️ Navigation: Bottom bar labels are larger and easier to read.
- ⚡️ Manga: The manga page has a title with the genre filter at the top, and chapter rows no longer repeat the chapter number.
- 🦺 Player: Fixed the video continuing to play in the background after closing the picture-in-picture window.
- 🏗️ Anime / Manga: Removed the "Save locally" button; it belonged to the removed desktop offline mode, Downloads replaces it on Android.
- 🏗️ Player: Removed desktop-only options from the phone player settings: Anime4K, Preferences (keyboard shortcuts, screenshot folder), custom subtitle font files and keyboard hints; the manga reader no longer offers its fullscreen toggle.

## 1.9.15 — 20.10.2026 (versionCode 31044)

- 🎉 Player: On phones, tapping the speaker icon opens a volume slider instead of muting.
- ⚡️ Anime: Redesigned the download sheet with a short header, quick selection chips, a compact episode list that marks saved episodes and a fixed download button.
- ⚡️ Anime: Source options are much more compact: provider and server form one group, Subtitles / Dub and Download share a line, and Manual match, Cache and the list/grid toggle are small secondary actions.
- ⚡️ Anime: Redesigned the AniList list entry sheet with status chips, -/+ buttons for progress and score, dates side by side and a separated remove action.
- 🦺 Anime: Fixed the provider icon showing as a detached block next to the provider picker.
- 🦺 Anime: Fixed tapping an episode's thumbnail or play icon doing nothing; it now starts the episode like tapping its title.
- 🏗️ Anime: Removed the separate "Download to phone" and "Downloads" buttons; a single episode is now saved with "This episode" in the download sheet, and downloads stay in the Downloads tab.
- 🏗️ Anime: Removed the repeated anime title under the current episode; previous / next are now compact arrow buttons.

## 1.9.14 — 20.10.2026 (versionCode 31040)

- ⚡️ Anime: Source, audio (subtitles/dub) and download options are always visible instead of hidden in a collapsible section.
- ⚡️ Anime: Larger AniList edit button and a cleaner list, progress and rating sheet.
- ⚡️ Plugins: The top bar of every screen uses the same Plugins menu as Home.
- 🏗️ Anime: Removed the separate Play / continue button; playback starts from the player.
- 🏗️ Home: Removed the accent marks before section headings.

## 1.9.13 — 20.10.2026 (versionCode 31039)

- ⚡️ Anime: Redesigned the anime page in the style of Home with fewer frames, a clear play action, a calmer episode list and horizontal rows for related anime and recommendations.
- ⚡️ Navigation: Plugins in the top bar is now a quiet icon button on every phone screen.
- 🦺 Anime: Fixed relation labels covering the dub badge on related anime.

## 1.9.12 — 20.10.2026 (versionCode 31038)

- 🦺 Home: Fixed sections such as Missed sequels not appearing after adding them in Customize Home; they now show a loading state, an empty note or a retry.
- ⚡️ Home: Added a subtle theme-colour background and accent marks to section headings.

## 1.9.11 — 20.10.2026 (versionCode 31037)

- 🏗️ Home: Removed the genre filter row from Home.
- ⚡️ Home: Refined Home styling with clearer section headings, a subtle theme-colour header glow and more even spacing.

## 1.9.10 — 20.10.2026 (versionCode 31036)

- 🎉 Home: Added a "?" button to every section in Customize Home that explains what the section shows.
- ⚡️ Home: Simplified Home with fewer frames and buttons; Playlists, Customize and Plugins are now icon buttons beside the title.
- ⚡️ Home: Redesigned Customize Home with an on/off switch per section, simpler reordering and tidier section options.
- 🦺 Home: Fixed Continue only opening the series page; it now starts the episode in the player at the saved position.
- 🏗️ Home: Removed the separate "Series details" link from Continue watching cards.
- 🏗️ Navigation: Removed the sidebar (☰) button on phones; the Menu tab in the bottom bar is unchanged.

## 1.9.9 — 20.10.2026 (versionCode 31035)

- ⚡️ Anime: Redesigned the anime details header, episode list and online-stream episode selection for phones.
- ⚡️ Home: Switched Home, the plugin chooser, playlists and plugin workspaces to neutral surfaces, keeping the theme colour for accents.
- ⚡️ Home: Arranged the Customize Home section actions in even columns, with a single column for large text.
- ⚡️ Home: Aired Recently and Missed Sequels no longer auto-scroll or start hover trailers on phones.
- ⚡️ Performance: Reduced main-thread work while scrolling and when opening Home sheets.
- 🦺 Home: Fixed the plugin chooser search and close button moving off-screen while the keyboard is open.
- 🦺 Home: Fixed misaligned manga and carousel sections and the dub badge covering airing information.
- 🦺 Plugins: Fixed memory growing each time Home was revisited while plugins decorate its cards.

## 1.9.8 — 19.10.2026 (versionCode 31033)

- 🦺 Home: Show pinned plugins as compact icon buttons, keeping their names available to screen readers without overflowing the header.

## 1.9.7 — 19.10.2026 (versionCode 31032)

- ⚡️ Plugins: Added a shared phone layout for plugin contents and nested settings, with touch controls, keyboard-aware scrolling and Android Back navigation.
- ⚡️ Playlists: Reworked browsing, drafts, anime and episode selection, editing and active playlist controls into consistent mobile surfaces.
- 🦺 Plugins: Show saved pins beside the Home Plugins button, open the correct plugin directly and keep pin state consistent during saving.
- 🦺 Plugins: Display numeric selection values without changing the value type sent to plugins.
- 🦺 Playlists: Preserve drafts after failed saves, prevent repeated submissions and keep externally requested episodes associated with the correct anime.

## 1.9.6 — 19.10.2026 (versionCode 31031)

- ⚡️ Home: Replaced the background banner with a compact, image-independent header, integrated Plugins action and subtle static background accents.
- ⚡️ Plugins: Refined the Home chooser into a compact bottom sheet with separate open and pin targets, clear pinned states and keyboard-aware scrolling.

## 1.9.5 — 19.10.2026 (versionCode 31030)

- ⚡️ Home: Refined the banner crop and fade, image-led continuation cards and the customization sheet with clearer section controls.
- 🦺 Home: Fixed clipped carousel arrows on mobile Home sections.

## 1.9.4 — 19.10.2026 (versionCode 31029)

- 🎉 Home: Made existing section selection, options and reordering accessible on phones with touch controls.
- ⚡️ Home: Redesigned the mobile header, continuation cards, library rows and labeled actions while preserving the saved section order and settings.
- ⚡️ Home: Replaced the scrolling animated background with a compact static banner and manual continuation rows to reduce work during scrolling.
- ⚡️ Home: Improved genre filters, loading and retry states, long titles, touch targets and reduced-motion support.
- 🦺 Home: Avoid a duplicate settings request from the closed customization dialog on each Home load.

## 1.9.3 — 19.10.2026 (versionCode 31028)

- ⚡️ Updates: Redesigned the update menu and dialog with clearer versions, compact actions, download size and consistent progress, permission and error states.
- ⚡️ Updates: Improved text wrapping, reduced-motion support and localized release information headings.
- 🦺 Updates: Keep the update dialog above the Android navigation menu so its controls remain reachable.

## 1.9.2 — 18.10.2026 (versionCode 31027)

- 🦺 Update menu: Fixed the menu closing when checking for app updates.
- ⚡️ Update checks: Added a localized loading indicator, clearer errors, and a retry action.

## 1.9.1 — 18.10.2026 (versionCode 31026)

- 🎉 Updates: Download, verify and install newer APK releases through Android PackageInstaller, with source permission and system confirmation when required
- 🎉 Updates: Confirm the actual installed version once after a successful app replacement and offer an app-opening notification when notifications are allowed
- ⚡️ Updates: Preserve installation state across process restarts and reuse verified APKs after denied permission or cancelled installation
- ⚡️ Updates: Check on app start or resume with an hourly freshness limit instead of periodic release polling
- 🦺 Navigation: Simplified the Home roof and Download Notifier arrow in the shared outline catalogue, including saved navigation icons

## 1.8.8 — 18.10.2026 (versionCode 31023)

- 🦺 Navigation: Redrew the existing control icons with consistent outline geometry across tabs, Menu and navigation customization
- 🦺 Navigation: Renewed saved built-in icons without resetting tab placement, order or hidden entries
- 🦺 Updates: Verify downloaded APK size, checksum, package, version, signing certificate and device compatibility before reporting success
- ⚡️ Updates: Keep downloads running through Android DownloadManager with progress, retry and restored status after restarting the app
- ⚡️ Updates: Show the available version and shared download status in Menu and the update window
- 🎉 Updates: Added an explicit action to open a verified downloaded APK

## 1.8.6 — 18.10.2026 (versionCode 31021)

- 🏗️ Player: Removed the floating Hoster Player launcher from its local plugin source
- 🦺 Navigation: Removed the styles that painted dark backgrounds behind menu labels
- 🏗️ Android: Replaced the legacy Offline page with Downloads; old Offline links now open Downloads
- 🦺 Navigation: Preserved the order and placement of saved entries when removing legacy Offline navigation

## 1.8.4 — 17.10.2026 (versionCode 31019)

- ⚡️ Navigation: Made the bottom tab bar easier to read, with larger icons and labels and a clearer active state

## 1.8.5 — 18.10.2026 (versionCode 31020)

- 🎉 Navigation: Added tools to move and reorder entries between the bottom bar and Menu
- ⚡️ Navigation: Refreshed the mobile bottom bar and Menu panel with the installed design
- 🦺 Navigation: Reset restores the default Downloads tab

## 1.8.3 — 17.10.2026 (versionCode 31018)

- 🦺 Updates: The update popup now compares the installed Android app version against stable releases of `Lampe332/seanime-mobile` instead of desktop Seanime releases
- ⚡️ Updates: The download button saves the matching `Seanime-Mobile-<version>.apk` directly to Downloads
- 🏗️ Updates: Desktop server updates, their changelogs and announcements are no longer fetched on the phone, and the desktop update channels are hidden

## 1.8.2 — 17.10.2026 (versionCode 31017)

- **18+ wieder einstellbar** (GitHub-Version): *Settings → Enable adult content* und *Blur adult content* sind zurück, wie im Original-Seanime, standardmäßig aus. Dazu wieder der „Adult“-Schalter in Suche und Listen.

## 1.8.1 — 17.10.2026 (versionCode 31016)

- **Frisch installiert zeigt die App keine Animes und Mangas mehr.** Startseite, Discover, Suche, Kalender, Listen, Manga und Detailseiten bleiben leer (Hinweis „No content yet"), bis ein AniList-Token hinzugefügt oder eine Inhalts-Erweiterung (Online-Streaming, Manga, Torrent, Custom Source) installiert ist, z. B. über ein eigenes Marketplace-Repository. Plugins zählen nicht. Einstellungen, Erweiterungen und Downloads bleiben erreichbar. Das Backend fragt bis dahin auch nichts bei AniList ab.

## 1.8.0 — 16.10.2026 (versionCode 31015)

- **App komplett auf Englisch**, Deutsch bleibt wählbar: *Settings → App language* (English / Deutsch). Gilt für Downloads, Folgen-Auswahl, Kalender, Manga-Downloads, Offline-Player, Benachrichtigungen und Meldungen. Standard ist Englisch.
- Die Sprachwahl wird an die nativen Android-Teile (Offline-Player, Download-Benachrichtigung) weitergegeben; nach dem Umschalten lädt die App einmal neu.
- Englische Mehrzahlformen korrigiert („1 chapter“ statt „1 chapters“).

## 1.7.0 — 16.10.2026 (versionCode 31014)

- **Einrichtungs-Tutorial beim ersten Start:** Eine interaktive Tour führt Schritt für Schritt durch Menu → Extensions → Marketplace → Repository hinzufügen → Streaming-Erweiterung installieren, inklusive Manga-Hinweis. Der hervorgehobene Knopf wird jeweils selbst angetippt, „Skip" ist jederzeit möglich.
- Tutorial erneut starten: *Settings → Extensions → Show tutorial*. Wer schon eine Streaming-Erweiterung hat, bekommt es nach dem Update nicht automatisch angezeigt.
- Einrichtungs-Assistent auf Android verkürzt: kein Player-Schritt mehr, keine Desktop-Optionen (Discord, Transcoding). Online Streaming ist standardmäßig an, NSFW aus.
- Tour-System robuster: Taps im Spotlight erreichen den echten Knopf, die Tour liegt über dem Android-Menü, Ziele werden mittig gescrollt, Tippen in Textfeldern schaltet die Tour nicht weiter.

## 1.6.0 — 16.10.2026 (versionCode 31013)

- **Staffel / Folgen herunterladen** in der Animeansicht: ganze Staffel, ab Folge …, einzelne Folgen. Vorhandene oder eingeplante Folgen derselben Sprachfassung werden übersprungen.
- **Dauerhafte Download-Warteschlange**: Quellen werden erst bei freiem Platz aufgelöst, maximal zwei Videos gleichzeitig. Übersteht Seitenwechsel und App-Neustart; pausieren, fortsetzen, entfernen.
- **Downloads-Tab mit Anime und Manga.** Manga mit lokal gespeichertem Cover, Infos und Kapitelübersicht; heruntergeladene Kapitel öffnen den Manga-Reader, auch offline.
- Manga-Downloads starten auf Android sofort (`startNow: true`).
- Routenfehler beim Öffnen eines Manga behoben (numerische IDs werden normalisiert).
- Mehrere Anime auswählen und gemeinsam löschen; „Anime löschen“ in der Detailansicht.

## 1.5.0 (31012)

- Downloads als Route `/android-downloads` in der Haupt-App, mit unterer Navigation und aktivem Tab.
- Anime-Übersicht mit Covern; Folgenansicht mit Banner, Jahr, Format, Bewertung, Genres, Beschreibung und Folgenbildern.
- Bilder und Metadaten werden dauerhaft lokal gespeichert und funktionieren offline.
- Offline-Wiedergabe direkt aus der Folgenansicht; Fehler beim direkten Player-Start behoben.

## 1.4.1 (31011)

- Downloads nach Anime gruppiert und nach Folgennummer sortiert; Filter Alle / Bereit / Aktiv; Speicherübersicht.
- Offline-Player (Media3/ExoPlayer): 16:9, Querformat-Vollbild, −5/+10 s, Doppeltippen, Tempo 0,5–2×, Untertitel.
- Wiedergabeposition wird gespeichert; nächste gespeicherte Folge wird angeboten.

## 1.4.0 (31010)

- Torrent- und Debrid-Funktionen auf Android deaktiviert (Oberfläche und API gesperrt).
- Offline-Downloads für direkte MP4- und HLS-Quellen.

## 1.3.3 (31009)

- Kalenderquelle wählbar: Meine AniList oder Alle Anime.
- Mehrfachauswahl aller sechs AniList-Status.
- Alle Anime lädt sämtliche Sendezeiten des gewählten Tages; fünf Minuten Zwischenspeicher.
- Kompaktere Überschrift, deutlichere Terminzellen, größere Folgenkarten; sichtbare Lade- und Fehlerzustände.
- Sechs Unit-Tests für den globalen Sendeplan.

## 1.3.2

- Sendeplan auf Handys als Monatskalender mit Folgenanzahl je Tag, Monatswechsel, Heute-Knopf, wählbarem Wochenbeginn.

## 1.3.1

- Home-Auswahlfelder bleiben im Dialog; Plugin-Übersicht mit Suche und größeren Pin-Flächen.
- Plugin-DOM-Beobachter und WebSocket-Verarbeitung effizienter.
- Einstellungen zeigen Backend-Version und APK-Version getrennt.

## Frühere Mobile-Korrekturen

- Aktiver Bereich in der unteren Navigation markiert; scrollbares, beschriftetes Menü.
- Android-Zurück schließt Dialoge und Menü vor dem Verlassen der Seite.
- Externe Seiten mit eigener Zurück-Navigation; Benachrichtigungsberechtigung wird einmal angefragt.
- System-Dateiauswahl für Importe, Android-Speicherdialog für Downloads und Exporte bis 25 MiB.
- Manga-Reader-, Resume-, Doppelseiten- und Bild-im-Bild-Korrekturen.
- WebView-Debugging nur in Debug-Builds.
