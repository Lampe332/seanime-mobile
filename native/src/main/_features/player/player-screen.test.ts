import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

// player-screen.tsx renders mpv and cannot run in Node; these read its source for the two rules of the code check (06.11.).
const source = readFileSync(join(__dirname, "player-screen.tsx"), "utf8")

describe("player screen", () => {
    it("holds the extension host only while a stream of its sources plays, from one effect on a yes/no value; adds a source's audio files", () => {
        expect(source).toContain('import { holdHost, isHostProvider, releaseHost } from "@/aniyomi"')
        expect(source).toContain("const holdsHost = holdsHostNow(!!online && isHostProvider(online.params.provider), playing, mini)")
        expect(source).toContain("React.useEffect(() => holdHostWhilePlaying(holdsHost, holdHost, releaseHost), [holdsHost])")
        expect(source).toContain("React.useMemo(() => JSON.parse(audioFilesKey) as { url: string; language: string }[], [audioFilesKey])")
        expect(source).toMatch(/for \(const \[index, track\] of audioFiles\.entries\(\)\) \{\s+await view\.addAudio\(track\.url, index === 0 \? "select" : "auto"/)
    })

    it("gives every mpv view its open options and subtitle look, also the new view of a refreshed online stream", () => {
        expect(source).toContain("key={viewKey}")
        // the options' key is the view's key (plus the headers of a stream played without the proxy, docs/EIGENER-KERN.md,
        // plus the source's own options of player-logic's fixed list; a source without them keeps the key as before)
        expect(source).toContain("const optionsKey = (headerOptions.length ? `${viewKey}|${headerOptions[0][1]}` : viewKey) + (sourceOptions.length ? `|${sourceOptionsKey}` : \"\")")
        expect(source).toMatch(/setOptionsView\(optionsKey\)\)[\s\S]{0,80}\}, \[optionsKey, headerOptions, sourceOptionValues, anime4k\]\)/)
        // every option of the list goes in, the left-out ones at their defaults: a new source never keeps the old ones
        expect(source).toContain("React.useMemo(() => sourceMpvOptionValues(sourceOptions), [sourceOptions])")
        // the source's options are kept by their text: a new info object with the same options sets nothing again
        expect(source).toContain("React.useMemo(() => JSON.parse(sourceOptionsKey) as [string, string][], [sourceOptionsKey])")
        // Anime4K's shaders (settings → Playback) go in with the open options, before the file plays
        expect(source).toContain("[...MPV_OPEN_OPTIONS, ...headerOptions, ...sourceOptionValues, ...shaderOptions, ...fontOptions]")
        expect(source).toContain("Promise.all([anime4kOpenOptions(anime4k), subtitleFontOpenOptions()])")
        expect(source).toContain("const mpvOptionsSet = optionsView === optionsKey")
        const onLoad = source.slice(source.indexOf("onLoad={"), source.indexOf("onPlaybackStateChange={"))
        expect(onLoad).toContain("applySubtitleStyle()")
    })

    it("hands back the orientation when it goes without close()", () => {
        expect(source).toMatch(/React\.useEffect\(\(\) => \(\) => \{\s*endPlayerOrientation\(\)\s*\}, \[\]\)/)
        // swipes change neither the window brightness nor the media volume (Nick 24.11.)
        expect(source).not.toMatch(/writeBrightness|writeVolume|classifySwipe/)
        // close() and unmount end a fullscreen like leaving it (upright hold), never a bare unlock
        expect(source).not.toContain("releaseOrientation")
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
