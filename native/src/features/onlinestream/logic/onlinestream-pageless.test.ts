import type { PlaybackInfo } from "@/api/types"
import { describe, expect, it } from "vitest"
import type { LanguagePin, Source } from "./onlinestream-languages"
import { keepStreamPlace, loadPinned, pagelessFailed, pagelessHeights, pagelessLoaded, pickPagelessLanguage, pickPagelessQuality, resumedStream, retryPageless, type StreamPlace, streamPlace } from "./onlinestream-pageless"
import { detachedOnline, type OnlinePlayback, type OnlinePlayerEvents } from "./onlinestream-player.atoms"

const source = (server: string, quality: string, audioLanguages: string[], more: Partial<Source> = {}) => ({
    server, quality, audioLanguages, url: `https://x.example/${server}/${quality}.m3u8`, type: "m3u8", label: `${server} · ${quality}`, headers: { Referer: `https://${server}.example/` }, ...more,
}) as unknown as Source
const german = source("One", "1080p", ["de"])
const several = source("One", "720p", ["ja", "en"], { audioTracks: [{ url: "https://x.example/en.aac", language: "en" }], mpvOptions: [["a", "b"]] })
const spanish = source("Two", "1080p", ["es"], { subtitles: [{ url: "https://x.example/es.vtt", language: "Spanish" }] } as unknown as Partial<Source>)
const list = [german, several, spanish]

const pageEvents = { current: {} as OnlinePlayerEvents }
/** The page plays German; `more` = what the page wrote last */
const playing = (more: Partial<OnlinePlayback> = {}, pin: LanguagePin = { language: "de", source: { server: "One", quality: "1080p" } }) => ({
    info: { id: `${german.url}#0`, streamUrl: german.url, media: { id: 21 }, streamType: "url" } as unknown as PlaybackInfo,
    params: { mediaId: 21, episodeNumber: 3, provider: "p", server: "One", quality: "", dubbed: false },
    reload: 0, headers: german.headers, startSeconds: 561, startPaused: false, startPlaying: true, loadingState: null, playbackError: null,
    hasNext: true, hasPrevious: true, qualities: ["1080p", "720p"], quality: "1080p", audio: { stream: ["de"], others: ["ja", "en", "es"], language: "de", switching: false },
    sources: { list, pin, episode: { id: "e3", number: 3, title: "Three" } }, subtitlePreference: undefined, download: null, events: pageEvents, ...more,
}) as unknown as OnlinePlayback
const pageless = (more?: Partial<OnlinePlayback>, pin?: LanguagePin) => detachedOnline(playing(more, pin), pageEvents)!
const at = (online: OnlinePlayback, seconds: number, paused = false): StreamPlace => ({ id: online.info.id, seconds, paused })

describe("detachedOnline with the episode's sources", () => {
    it("keeps languages and qualities and does not touch the running stream", () => {
        const left = pageless()
        expect(left).toMatchObject({ pageGone: true, hasNext: false, hasPrevious: false, reload: 0, qualities: ["1080p", "720p"], audio: { language: "de" } })

        expect(left.info.id).toBe(`${german.url}#0`)
        expect(left.events.current).toBeNull()
        expect(detachedOnline(left, pageEvents)).toBe(left)
    })

    it("opens the picked language itself when the page left before its stream was built", () => {
        const back = { language: "de", source: { server: "One", quality: "1080p" } }
        const pin: LanguagePin = { language: "es", source: { server: "Two", quality: "1080p" }, remember: "all", switching: true, back }
        const waiting = { info: { ...playing().info, id: "online:21:3", streamUrl: "" }, loadingState: "Loading", startSeconds: 840, startPaused: true, startPlaying: false }
        const left = pageless(waiting, pin)
        expect(left).toMatchObject({ loadingState: null, startSeconds: 840, startPaused: true, headers: spanish.headers, audio: { language: "es", switching: true } })
        expect(left.info.streamUrl).toBe(spanish.url)
        expect(left.sources!.pin.back).toEqual(back)
    })

    it("without sources: no qualities, as for every provider that names no languages", () => {
        expect(pageless({ sources: undefined, audio: undefined }).qualities).toEqual([])
    })
})

describe("heights that become known without the page", () => {
    const heightsOf = (url: string) => url === german.url ? [1080, 480] : undefined

    it("are listed while the stream plays on, and a picked one loads the same address at the same place", () => {
        const left = pageless()
        const known = pagelessHeights(left, heightsOf)
        expect(known).toMatchObject({ reload: 0, qualities: ["1080p", "720p", "480p"], quality: "1080p", audio: { language: "de" } })
        expect(known.info).toBe(left.info)
        expect(pagelessHeights(known, heightsOf)).toBe(known)
        const small = pickPagelessQuality(known, "480p", at(known, 700))
        expect(small).toMatchObject({ reload: 1, height: 480, quality: "480p", startSeconds: 700, audio: { language: "de" }, info: { streamUrl: german.url } })
    })
})

describe("a language picked without the page", () => {
    it("opens its source at the same place with its own headers, subtitles and note", () => {
        const left = pageless()
        const next = pickPagelessLanguage(left, "es", false, at(left, 840.5))
        expect(next).toMatchObject({
            reload: 1, startSeconds: 840.5, startPaused: false, startPlaying: true, headers: spanish.headers, quality: "1080p", qualities: ["1080p"],
            params: { server: "Two", episodeNumber: 3 }, pageGone: true, download: { url: spanish.url },
            audio: { stream: ["es"], language: "es", switching: true },
        })
        expect(next.audio!.notes!.es).toBe("Two · 1080p")
        expect(next.info).toMatchObject({ id: `${spanish.url}#1`, streamUrl: spanish.url, media: { id: 21 } })
        expect(next.info.subtitleTracks).toHaveLength(1)
    })

    it("stays paused when it was paused", () => {
        const left = pageless()
        expect(pickPagelessLanguage(left, "es", false, at(left, 840, true))).toMatchObject({ startSeconds: 840, startPaused: true, startPlaying: false })
    })

    it("takes the tracks of a stream with several languages along and drops them again", () => {
        const left = pageless()
        const english = pagelessLoaded(pickPagelessLanguage(left, "en", false, at(left, 10)))
        expect(english.info).toMatchObject({ audioTracks: several.audioTracks, mpvOptions: several.mpvOptions })
        expect(english.audio).toMatchObject({ stream: ["ja", "en"], language: "en", switching: false })
        const japanese = pickPagelessLanguage(english, "ja", true, at(english, 20))
        expect(japanese.info).toBe(english.info)
        expect(japanese.audio!.language).toBe("ja")
        const back = pickPagelessLanguage(japanese, "de", false, at(japanese, 20))
        expect(back.info).not.toHaveProperty("audioTracks")
        expect(back.info).not.toHaveProperty("mpvOptions")
        expect(back.reload).toBe(2)
    })

    it("goes back to what played, at the same place, when the source does not load", () => {
        const left = pageless()
        const failed = pagelessFailed(pickPagelessLanguage(left, "es", false, at(left, 840, true)))
        expect(failed).toMatchObject({ startSeconds: 840, startPaused: true, headers: german.headers, params: { server: "One" }, audio: { language: "de", switching: false } })
        expect(failed.info.streamUrl).toBe(german.url)
        expect(failed.sources!.pin.back).toBeUndefined()
        expect(pagelessFailed(failed)).toBe(failed)
    })

    it("keeps place and way back on a second tap while the first still loads", () => {
        const left = pageless()
        const first = pickPagelessLanguage(left, "es", false, at(left, 840))
        const second = pickPagelessLanguage(first, "ja", false, at(first, 0.1))
        expect(second).toMatchObject({ startSeconds: 840, audio: { language: "ja", switching: true } })
        expect(pagelessFailed(second).info.streamUrl).toBe(german.url)
    })

    it("once loaded the way back is gone, and an unknown language or a stream without sources changes nothing", () => {
        const left = pageless()
        const loaded = pagelessLoaded(pickPagelessLanguage(left, "es", false, at(left, 840)))
        expect(loaded.sources!.pin).toEqual({ language: "es", source: { server: "Two", quality: "1080p" } })
        expect(pagelessLoaded(loaded)).toBe(loaded)
        expect(pickPagelessLanguage(left, "fr", false, null)).toBe(left)
        const plain = pageless({ sources: undefined })
        expect(pickPagelessLanguage(plain, "es", false, null)).toBe(plain)
    })

    it("switches the quality on the same server and tries again where it stood", () => {
        const left = pageless()
        const sharp = pickPagelessQuality(left, "720p", at(left, 840))
        expect(sharp).toMatchObject({ quality: "720p", startSeconds: 840, params: { quality: "720p" }, audio: { language: "ja" } })
        const broken = { ...left, playbackError: () => "gone" }
        expect(retryPageless(broken, 700, at(left, 840))).toMatchObject({ reload: 1, startSeconds: 700, playbackError: null, headers: german.headers })
        expect(retryPageless(broken, undefined, at(left, 840)).startSeconds).toBe(840)
        expect(retryPageless(broken, undefined, null).startSeconds).toBe(561)
    })
})

describe("the place of the running stream", () => {
    it("a player built anew goes on there, not where the last switch began", () => {
        const left = pageless()
        const time = { current: { currentTime: 0, paused: false } }
        keepStreamPlace(left.info.id, time)
        expect(resumedStream(left, streamPlace()).startSeconds).toBe(561)
        time.current = { currentTime: 840, paused: true }
        expect(resumedStream(left, streamPlace())).toMatchObject({ startSeconds: 840, startPaused: true, startPlaying: false })
    })

    it("another stream and one without languages start as they did", () => {
        const left = pageless()
        const switched = loadPinned(left, { language: "es", source: { server: "Two", quality: "1080p" } })
        expect(resumedStream(switched, at(left, 840)).startSeconds).toBe(561)
        const plain = pageless({ audio: undefined, sources: undefined })
        expect(resumedStream(plain, at(plain, 840))).toBe(plain)
    })
})
