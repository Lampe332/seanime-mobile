import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

// player-screen.tsx renders mpv and cannot run in Node; these read its source for the two rules of the code check.
const read = (file: string) => readFileSync(join(__dirname, file), "utf8")
const source = read("player-screen.tsx")
const tracks = read("logic/use-player-tracks.ts")
const openOptions = read("logic/use-open-options.ts")
const gestures = read("logic/use-player-gestures.ts")
const place = read("logic/use-player-place.ts")

describe("player screen", () => {
    it("offers Skip only once the picture is there, not over the loading picture", () => {
        expect(source).toContain("const skipRowOn = started && countdown === null")
    })

    it("keeps auto next and the sleep timer going where timers stand still (picture in picture, another app in front)", () => {
        expect(source).toContain('endAction(sleepTimer, autoNext, playlist.hasNextEpisode, closingRef.current, !pip && AppState.currentState === "active")')
        // a countdown that runs when the picture gets small ends there
        expect(source).toMatch(/if \(nativeEvent\.isActive && countdown !== null\) endCountdown\(\)/)
        // the sleep timer's end time is read with the player's own progress, before anything can return
        expect(source).toMatch(/onProgress=\{\(\{ nativeEvent \}\) => \{\s+checkSleepTimer\(\)/)
        expect(read("logic/use-player-countdowns.ts")).toContain("if (sleepTimerExpired(sleepTimer, Date.now())) fire()")
    })

    it("tells a stream that broke off once: mpv reports the same end twice, and the second one skipped a server", () => {
        expect(source).toMatch(/if \(endedRef\.current \|\| brokeOffRef\.current\) return/)
        expect(source).toMatch(/brokeOffRef\.current = true\s+const error = endedEarlyText/)
        // playing again or a fresh source makes the next break count
        expect(source).toContain("brokeOffRef.current = stillEnded(brokeOffRef.current, state)")
        expect(source).toMatch(/if \(!start\) return\s+brokeOffRef\.current = false/)
    })

    it("keeps the place a broken stream really got to, not the end mpv then stands at", () => {
        expect(source).toMatch(/const at = playedRef\.current\.played \|\| startPosition\s+timeRef\.current = \{ \.\.\.timeRef\.current, currentTime: at \}\s+saveOffline\(at, false\)/)
    })

    it("goes on by itself once when the connection is back, only for what broke off without one", () => {
        expect(source).toMatch(/else if \(!isOnline\) lostRef\.current = true\s+else if \(lostRef\.current\) \{/)
        expect(source).toMatch(/lostRef\.current = false\s+goOnline\(\)\s+\}, BACK_ONLINE_MS\)/)
    })

    it("does a seek made before the file was open once it is", () => {
        expect(source).toContain("const early = openedId.current === info?.id ? null : pendingSeek.current")
        expect(source).toContain("if (early) mpv.current?.seekTo(early.time)")
    })

    it("holds the extension host only while a stream of its sources plays, from one effect on a yes/no value; adds a source's audio files", () => {
        expect(source).toContain('import { holdHost, isHostProvider, releaseHost } from "@/aniyomi"')
        expect(source).toContain("const holdsHost = holdsHostNow(!!online && isHostProvider(online.params.provider), playing, mini)")
        expect(source).toContain("React.useEffect(() => holdHostWhilePlaying(holdsHost, holdHost, releaseHost), [holdsHost])")
        expect(tracks).toContain("React.useMemo(() => JSON.parse(audioFilesKey) as { url: string; language: string }[], [audioFilesKey])")
        expect(tracks).toContain('view.addAudio(offlineFiles.audioUrl, "select", offlineFiles.audioTitle, offlineFiles.audioLanguage)')
        expect(tracks).toMatch(/for \(const \[index, track\] of audioFiles\.entries\(\)\) \{\s+await view\.addAudio\(track\.url, index === 0 \? "select" : "auto"/)
    })

    it("gives every mpv view its open options and subtitle look, also the new view of a refreshed online stream", () => {
        expect(source).toContain("key={viewKey}")
        // the options' key is the view's key (plus the headers of a stream played without the proxy,
        // plus the source's own options of player-logic's fixed list; a source without them keeps the key as before)
        expect(openOptions).toContain("const optionsKey = (headerOptions.length ? `${viewKey}|${headerOptions[0][1]}` : viewKey) + (sourceOptions.length ? `|${sourceOptionsKey}` : \"\")")
        expect(openOptions).toMatch(/setOptionsView\(optionsKey\)\)[\s\S]{0,80}\}, \[optionsKey, streamed, headerOptions, sourceOptionValues, anime4k, mpv\]\)/)
        // every option of the list goes in, the left-out ones at their defaults: a new source never keeps the old ones
        expect(openOptions).toContain("React.useMemo(() => sourceMpvOptionValues(sourceOptions), [sourceOptions])")
        // the source's options are kept by their text: a new info object with the same options sets nothing again
        expect(openOptions).toContain("React.useMemo(() => JSON.parse(sourceOptionsKey) as [string, string][], [sourceOptionsKey])")
        // Anime4K's shaders (settings → Playback) go in with the open options, before the file plays
        expect(openOptions).toContain("[...MPV_OPEN_OPTIONS, ...streamOpenOptions(streamed), ...headerOptions, ...sourceOptionValues, ...shaderOptions, ...fontOptions]")
        expect(openOptions).toContain("Promise.all([anime4kOpenOptions(anime4k), subtitleFontOpenOptions()])")
        expect(openOptions).toContain("const mpvOptionsSet = optionsView === optionsKey")
        const onLoad = source.slice(source.indexOf("onLoad={"), source.indexOf("onPlaybackStateChange={"))
        expect(onLoad).toContain("applySubtitleStyle()")
    })

    it("hands back the orientation when it goes without close()", () => {
        expect(source).toMatch(/React\.useEffect\(\(\) => \(\) => \{\s*endPlayerOrientation\(\)\s*\}, \[\]\)/)
        // swipes change neither the window brightness nor the media volume
        expect(source + gestures + place).not.toMatch(/writeBrightness|writeVolume|classifySwipe/)
        // close() and unmount end a fullscreen like leaving it (upright hold), never a bare unlock
        expect(source + gestures + place).not.toContain("releaseOrientation")
    })

    it("counts only played positions for the 80 % mark and treats an early end as an error", () => {
        const onProgress = source.slice(source.indexOf("onProgress={"), source.indexOf("onBuffer={"))
        expect(onProgress).toContain("playedPosition(")
        expect(onProgress).toContain("shouldSendCompleted(completedRef.current, played, d)")
        const ended = source.slice(source.indexOf("const handleEnded = () => {"), source.indexOf("events.ended(autoNext)"))
        expect(ended).toContain("endedEarly(playedRef.current.played, timeRef.current.duration)")
        expect(ended).toContain("onlineEvents.current.error(error)")
        // seeks reset it: the player's own (seekTo) and mpv's (lock screen)
        expect(source).toMatch(/const target = clampTime\(time, timeRef\.current\.duration\)\s*playedRef\.current = \{ played: target/)
        expect(source.slice(source.indexOf("onSeek={"), source.indexOf("onError={"))).toContain("seeking: true")
    })
})

describe("the player's layout", () => {
    const code = source.replace(/\r\n/g, "\n")

    it("has the centre buttons exactly in the middle of the frame, without insets or bars", () => {
        expect(code).toContain('position: "absolute", left: 0, top: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center",')
    })

    it("closes with the X in every size", () => {
        expect(code).toMatch(/<BarButton label=\{t\("Close player", "Player schließen"\)\} onPress=\{\(\) => void close\(\)\}>/)
    })

    it("gives the menu what left the bars: volume, picture in picture, the TV", () => {
        const menu = code.slice(code.indexOf("<PlayerMenu"))
        for (const prop of ["volume={{", "onPictureInPicture={", "onCast={"]) expect(menu).toContain(prop)
    })

    it("has two icons without words at the top right: subtitles and audio, then the settings", () => {
        const bar = code.slice(code.indexOf("{/* Top bar */}"), code.indexOf("</BarDiscContext>"))
        const right = bar.slice(bar.indexOf("{title}</Text>}"))
        expect(right.match(/<BarButton /g)).toHaveLength(2)
        expect(right.indexOf('openMenu("languages", button)')).toBeGreaterThan(0)
        expect(right.indexOf('openMenu("main", button)')).toBeGreaterThan(right.indexOf('openMenu("languages", button)'))
        expect(right).toContain("label={languagesText}")
        expect(right).toContain("label={settingsText}")
        expect(bar).not.toContain('openMenu("quality"')
    })

    it("moves the subtitles with the bars outside React's state", () => {
        expect(code).toContain("const stop = bars.subscribe(follow)")
        expect(code).toContain("[bars, barsSubMargin, skipSubMargin, restingMarginX, subMarginX, subScale, menuCovers, loaded, subMargin, playingSubKind, posShare, applySubtitleStyle]")
    })
})
