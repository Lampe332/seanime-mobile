import type { AnilistAnime, OnlineEpisode, OnlineEpisodeSource, StreamVideo } from "@/api/types"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
    matchedTitle,
    buildOnlineStream,
    rebuiltStream,
    chooseVideoSource,
    episodeServers,
    needsProxy,
    onlineDownloadRequest,
    playableVideoSources,
    pickedVideoSource,
    streamChoices,
    preferredOnlineSubtitle,
    errorOfSource,
    isNoEntryFound,
    onlineSourceFailure,
    onlineSourceKey,
    onlineStreamKey,
    carriedStreamPick,
    ofWantedHeight,
    qualityNames,
    splitByHeight,
    wantedHeightOf,
} from "./onlinestream-source"
import { streamInfo } from "./onlinestream-pageless"

describe("the real heights of a stream", () => {
    const source = (quality: string, url = "https://x.example/a.m3u8", more: object = {}) => ({ url, quality, server: "One", type: "m3u8", headers: {}, ...more }) as unknown as StreamVideo
    const heights = (url: string) => url.endsWith("a.m3u8") ? [1080, 720, 480] : undefined
    const names = (sources: StreamVideo[]) => splitByHeight(sources, heights).map(entry => entry.quality)

    it("become one entry each, also where the provider lists them itself or names none", () => {
        expect(names([source("1080p")])).toEqual(["1080p", "720p", "480p"])
        expect(names([source("480p"), source("1080p"), source("720p")])).toEqual(["1080p", "720p", "480p"])
        expect(names([source("Auto")])).toEqual(["1080p", "720p", "480p"])
        expect(names([source("Auto", "https://x.example/b.m3u8")])).toEqual(["Auto"])
        expect(names([source("1080p - Sub", undefined, { server: "Two" }), source("1080p")])).toEqual(["1080p - Sub", "720p - Sub", "480p - Sub", "1080p", "720p", "480p"])
    })
    it("leave unchanged sources the very same and are added only once", () => {
        const plain = [source("1080p", "https://x.example/b.m3u8")]
        expect(splitByHeight(plain, heights)).toBe(plain)
        const single = [source("720p")]
        expect(splitByHeight(single, () => [720])).toBe(single)
        const split = splitByHeight([source("Auto")], heights)
        expect(splitByHeight(split, heights)).toBe(split)
    })
    it("play for the stored quality, which has the last word over the provider's name", () => {
        const split = splitByHeight([source("1080p")], heights)
        const played = (quality?: string) => chooseVideoSource(split, "One", quality)?.quality
        expect([played("480p"), played("720p"), played("1080p"), played()]).toEqual(["480p", "720p", "1080p", "1080p"])
        expect([played("576p"), played("360p"), played("2160p")]).toEqual(["480p", "480p", "1080p"])
        expect(ofWantedHeight(split[0]!, split, "480p")).toBe(split[2])
        expect(ofWantedHeight(split[1]!, split, undefined)).toBe(split[0])
    })
    it("give the height to play, before they are known the stored quality's", () => {
        expect(wantedHeightOf(source("1080p"), "480p")).toBe(480)
        expect(wantedHeightOf(source("1080p"), undefined)).toBe(1080)
        expect(wantedHeightOf(source("Auto"), undefined)).toBe(0)
        expect(wantedHeightOf(splitByHeight([source("1080p")], heights)[1]!, "360p")).toBe(720)
    })
    it("list from the highest to the lowest, each once", () => {
        expect(qualityNames([source("480p"), source("1080p"), source("480p")])).toEqual(["1080p", "480p"])
        expect(qualityNames([source("480p"), source("Auto"), source("1080p")])).toEqual(["480p", "Auto", "1080p"])
    })
    it("do not load the running stream again when they become known", () => {
        const key = (played: StreamVideo) => onlineStreamKey({ wanted: true, held: false, provider: "p", dubbed: false, source: played, attempt: 0 })
        expect(key(splitByHeight([source("1080p")], heights)[2]!)).toBe(key(source("1080p")))
    })
    it("without the stored height the next lower one plays, else the next higher one", () => {
        const two = [source("1080p", "1"), source("480p", "2")]
        expect(chooseVideoSource(two, "One", "720p")?.quality).toBe("480p")
        expect(chooseVideoSource(two, "One", "360p")?.quality).toBe("480p")
    })
})

describe("why the chosen episode does not play", () => {
    const en = (english: string) => english
    const none = { noPlayableSource: false, sourceError: false, sourceErrorText: undefined, playbackError: null }
    it("a failed source request without the server's reason shows the cycler's error, else a plain text (never endless loading)", () => {
        expect(onlineSourceFailure({ ...none, sourceError: true, playbackError: "The stream did not start in time. Try another server or provider." }, en))
            .toBe("The stream did not start in time. Try another server or provider.")
        expect(onlineSourceFailure({ ...none, sourceError: true }, en)).toBe("The source could not load this episode. Try another server or source.")
        expect(onlineSourceFailure({ ...none, sourceError: true, sourceErrorText: "provider: 404" }, en)).toBe("provider: 404")
    })
    it("a source without a playable video, a playback error, or nothing", () => {
        expect(onlineSourceFailure({ ...none, noPlayableSource: true, playbackError: "x" }, en)).toBe("No playable source. Choose another server or source.")
        expect(onlineSourceFailure({ ...none, playbackError: "broken" }, en)).toBe("broken")
        expect(onlineSourceFailure(none, en)).toBeNull()
    })
    it("without a connection says that instead of advising another server or source", () => {
        const offline = "No internet connection, so the episodes could not be loaded."
        expect(onlineSourceFailure({ ...none, sourceError: true, online: false }, en)).toBe(offline)
        expect(onlineSourceFailure({ ...none, noPlayableSource: true, online: false }, en)).toBe(offline)
        expect(onlineSourceFailure({ ...none, playbackError: "Try another server or provider.", online: false }, en)).toBe(offline)
        expect(onlineSourceFailure({ ...none, online: false }, en)).toBeNull()
    })
})

describe("Retry source", () => {
    const source = { provider: "p", server: "hd-1", dubbed: false, episode: 3, url: "https://cdn.example/1080.m3u8", attempt: 0 }
    it("is a new source key with the same URL, so the old error goes and the stream loads again", () => {
        const before = onlineSourceKey(source)
        const failed = { key: before, message: "The stream did not start in time." }
        expect(errorOfSource(failed, before)).toBe("The stream did not start in time.")
        const retried = onlineSourceKey({ ...source, attempt: 1 })
        expect(retried).not.toBe(before)
        expect(errorOfSource(failed, retried)).toBeNull()
    })
    it("builds nothing until the source has answered again, then one new stream", () => {
        const stream = { wanted: true, held: false, provider: "p", dubbed: false, source: { server: "hd-1", quality: "1080p", url: source.url }, attempt: 0 }
        const before = onlineStreamKey(stream)
        expect(before).not.toBeNull()
        expect(onlineStreamKey({ ...stream, held: true })).toBeNull()
        expect(onlineStreamKey({ ...stream, held: true, source: { ...stream.source, url: "https://cdn.example/new.m3u8" } })).toBeNull()
        const after = onlineStreamKey({ ...stream, attempt: 1 })
        expect(after).not.toBeNull()
        expect(after).not.toBe(before)
        expect(onlineStreamKey({ ...stream, wanted: false })).toBeNull()
        expect(onlineStreamKey({ ...stream, source: undefined })).toBeNull()
    })
    it("plays an episode tapped in the list, also with \"Play as soon as it opens\" off", () => {
        const page = readFileSync(join(__dirname, "../onlinestream-page.tsx"), "utf8").replace(/\r/g, "")
        expect(page).toMatch(/const selectEpisode = [\s\S]{0,160}if \(playSavedOffline\(number\)\) return\n\s+askPlayOnLoad\(playEpisodeKey\(mediaId, number\)\)/)
    })

    it("plays on with what it finds first: not held to the source of before, and never paused", () => {
        const page = readFileSync(join(__dirname, "../onlinestream-page.tsx"), "utf8").replace(/\r/g, "")
        expect(page).toMatch(/setAudioPin\(current => current && \{ \.\.\.current, source: undefined \}\)\n\s+setRetrying\(sourceRequest\)/)
        expect(readFileSync(join(__dirname, "use-stream-place.ts"), "utf8")).toMatch(/startAgain = [\s\S]{0,420}setStartPlaying\(true\)/)
    })

    it("the page counts the new attempt only after the refetch", () => {
        const page = readFileSync(join(__dirname, "../onlinestream-page.tsx"), "utf8").replace(/\r/g, "")
        const retry = page.slice(page.indexOf("const retrySource = "), page.indexOf("// ── Starting playback"))
        expect(retry).toContain("setRetrying(sourceRequest)")
        expect(retry).toContain(".finally(() => sourceAnswered(sourceRequest))")
        expect(retry).not.toContain("setStreamReload")
    })
    it("a list without episodes takes Home's play wish back", () => {
        const page = readFileSync(join(__dirname, "../onlinestream-page.tsx"), "utf8").replace(/\r/g, "")
        expect(page).toMatch(/if \(wantedFromEmpty === null\) return\n\s*resetPlayNext\(\)/)
    })
    it("keeps an error with its own source only", () => {
        expect(errorOfSource(null, onlineSourceKey(source))).toBeNull()
        expect(errorOfSource({ key: onlineSourceKey({ ...source, server: "hd-2" }), message: "x" }, onlineSourceKey(source))).toBeNull()
    })
})

const src = (quality: string, extra: Partial<StreamVideo> = {}): StreamVideo =>
    ({ server: "hd-1", url: `https://cdn.example/${quality}.m3u8`, quality, type: "m3u8", ...extra })

describe("online stream sources", () => {
    it("keeps only playable, distinct sources of the server and lists every server", () => {
        const source: OnlineEpisodeSource = {
            number: 1,
            servers: [{ server: "hd-2", status: "unavailable", error: "embed only" }],
            videoSources: [src("1080p"), src("1080p"), src("720p", { url: " " }), src("720p", { server: "hd-3" })],
        }
        expect(playableVideoSources(source, "hd-1").map(s => s.quality)).toEqual(["1080p"])
        expect(episodeServers(source)).toEqual(["hd-2", "hd-1", "hd-3"])
        expect(episodeServers(undefined)).toEqual([])
    })

    it("picks the stored quality, then its resolution, then auto, then the best one", () => {
        const sources = [src("360p"), src("720p - Group"), src("1080p"), src("auto")]
        expect(chooseVideoSource(sources, "hd-1", "720P - group")?.quality).toBe("720p - Group")
        expect(chooseVideoSource(sources, "hd-1", "720p - Other")?.quality).toBe("720p - Group")
        expect(chooseVideoSource(sources, "hd-1", "480p")?.quality).toBe("auto")
        expect(chooseVideoSource([src("360p"), src("1080p")], "hd-1", undefined)?.quality).toBe("1080p")
        expect(chooseVideoSource([src("720p"), src("720p default")], "hd-1", undefined)?.quality).toBe("720p default")
        expect(chooseVideoSource([], "hd-1", "1080p")).toBeUndefined()
    })

    it("plays sources with headers through the proxy with the token, others directly", () => {
        const withHeaders = src("1080p", {
            headers: { Referer: "https://site.example/" },
            subtitles: [{ url: "https://cdn.example/en.vtt", language: "English", isDefault: false }, { url: "https://cdn.example/de.vtt", language: "German", isDefault: true }],
        })
        expect(needsProxy(withHeaders)).toBe(true)
        const proxied = buildOnlineStream(withHeaders, "http://127.0.0.1:8080", "&token=abc")
        expect(proxied.url).toBe("http://127.0.0.1:8080/api/v1/proxy?url=" + encodeURIComponent(withHeaders.url)
            + "&headers=" + encodeURIComponent(JSON.stringify(withHeaders.headers)) + "&token=abc")
        expect(proxied.subtitles.map(s => [s.label, s.default, s.src.startsWith("http://127.0.0.1:8080/api/v1/proxy?url=")])).toEqual([
            ["English", false, true], ["German", true, true],
        ])

        const direct = buildOnlineStream(src("720p", { subtitles: [{ url: "https://cdn.example/a.vtt", language: "English", isDefault: false }] }), "http://127.0.0.1:8080", "")
        expect(direct.url).toBe("https://cdn.example/720p.m3u8")
        // without a default flag the first subtitle is the default
        expect(direct.subtitles[0]).toMatchObject({ src: "https://cdn.example/a.vtt", default: true })
        // through the proxy the player gets no headers of its own
        expect(proxied.headers).toBeUndefined()
        expect(direct.headers).toBeUndefined()
    })

    it("without the proxy (core area \"streams\") hands the provider's addresses and headers to the player", () => {
        const withHeaders = src("1080p", {
            headers: { Referer: "https://site.example/", Origin: "https://site.example" },
            subtitles: [{ url: "https://cdn.example/en.vtt", language: "English", isDefault: true }],
        })
        const stream = buildOnlineStream(withHeaders, "http://127.0.0.1:8080", "", true)
        expect(stream.url).toBe("https://cdn.example/1080p.m3u8")
        expect(stream.subtitles[0].src).toBe("https://cdn.example/en.vtt")
        expect(stream.headers).toEqual({ Referer: "https://site.example/", Origin: "https://site.example" })
        // a source without headers clears the ones of the stream before
        expect(buildOnlineStream(src("720p"), "http://127.0.0.1:8080", "", true).headers).toEqual({})
    })

    it("hands a source's separate audio files and mpv options to the player, the audio through the proxy like the video", () => {
        const withAudio = {
            ...src("1080p", { headers: { Referer: "https://site.example/" } }),
            audioTracks: [{ url: "https://cdn.example/ja.m4a", language: "Japanese" }],
            mpvOptions: [["referrer", "https://site.example/"]] as [string, string][],
        }
        const proxied = buildOnlineStream(withAudio, "http://127.0.0.1:8080", "&token=abc")
        expect(proxied.audioTracks).toEqual([{
            url: "http://127.0.0.1:8080/api/v1/proxy?url=" + encodeURIComponent("https://cdn.example/ja.m4a")
                + "&headers=" + encodeURIComponent(JSON.stringify(withAudio.headers)) + "&token=abc",
            language: "Japanese",
        }])
        expect(proxied.mpvOptions).toEqual([["referrer", "https://site.example/"]])
        const direct = buildOnlineStream(withAudio, "http://127.0.0.1:8080", "", true)
        expect(direct.audioTracks).toEqual([{ url: "https://cdn.example/ja.m4a", language: "Japanese" }])
        // a source without them brings neither
        const plain = buildOnlineStream(src("720p"), "http://127.0.0.1:8080", "", true)
        expect(plain.audioTracks).toBeUndefined()
        expect(plain.mpvOptions).toBeUndefined()
    })

    it("puts a stream's audio files and mpv options into the player's info (use-online-stream, use-online-player)", () => {
        const built = readFileSync(join(__dirname, "use-online-stream.ts"), "utf8")
        const player = readFileSync(join(__dirname, "use-online-player.ts"), "utf8")
        expect(built).toContain("const audioTracks = stream?.audioTracks")
        expect(built).toContain("const mpvOptions = stream?.mpvOptions")
        expect(player).toContain("streamInfo({ url: url ?? \"\", subtitles: subtitleTracks, audioTracks, mpvOptions }, streamReload)")
        const extras = { audioTracks: [{ url: "https://cdn.example/ja.m4a", language: "Japanese" }], mpvOptions: [["a", "b"]] as [string, string][] }
        expect(streamInfo({ url: "https://cdn.example/a.m3u8", ...extras }, 2)).toMatchObject({ ...extras, id: "https://cdn.example/a.m3u8#2" })
        expect(streamInfo({ url: "https://cdn.example/a.m3u8" }, 0)).not.toHaveProperty("audioTracks")
        expect(player).toMatch(/\}, \[url, streamReload, mediaId, currentEpisodeNumber, subtitleTracks, audioTracks, mpvOptions, /)
    })

    it("saves an episode from the provider URL, never the player's proxy URL with the token", () => {
        const media = { id: 21, title: { userPreferred: "One Piece" }, coverImage: { large: "https://img/c.jpg" }, bannerImage: "https://img/b.jpg" } as AnilistAnime
        const episode: OnlineEpisode = { number: 7, title: "Seven", image: "https://img/e7.jpg", description: "…" }
        const source = src("1080p", { headers: { Referer: "https://site.example/" }, subtitles: [{ url: "https://cdn.example/en.vtt", language: "English", isDefault: true }] })
        const request = onlineDownloadRequest({ media, episode, source, dubbed: true, provider: "medley" })
        expect(request).toMatchObject({
            url: "https://cdn.example/1080p.m3u8", type: "m3u8", headers: { Referer: "https://site.example/" }, mediaId: 21, episode: "7", dubbed: true,
            quality: "1080p", provider: "medley", server: source.server, title: "One Piece", coverUrl: "https://img/c.jpg", bannerUrl: "https://img/b.jpg", episodeTitle: "Seven",
            episodeImageUrl: "https://img/e7.jpg", subtitles: [{ url: "https://cdn.example/en.vtt", language: "English", isDefault: true }],
        })
        expect(JSON.stringify(request)).not.toMatch(/token|\/api\/v1\/proxy|127\.0\.0\.1/)
        expect(onlineDownloadRequest({ media, episode: { number: 5.5 }, source, dubbed: false })).toBeNull()
        expect(onlineDownloadRequest({ media, episode, source: src("720p", { type: "mp4", url: "https://cdn.example/a.mp4" }), dubbed: false })?.type).toBe("mp4")
    })

    it("applies the subtitle saved for the anime once mpv lists the tracks", () => {
        const tracks = [
            { id: 1, type: "audio", lang: "jpn", title: "" },
            { id: 1, type: "sub", lang: "English", title: "English" },
            { id: 2, type: "sub", lang: "German", title: "German" },
        ]
        expect(preferredOnlineSubtitle(tracks, { language: "german", label: "German" })).toBe(2)
        expect(preferredOnlineSubtitle(tracks, { off: true })).toBe(-1)
        // nothing saved or nothing matching: the player's usual choice runs
        expect(preferredOnlineSubtitle(tracks, undefined)).toBeNull()
        expect(preferredOnlineSubtitle(tracks, { language: "French" })).toBeNull()
    })
})

describe("no entry at the provider", () => {
    it("is the core's 404 'no matching entry found' only; other failures stay provider errors", () => {
        const failed = (status: number, error: string) => ({ response: { status, data: { error } } })
        expect(isNoEntryFound(failed(404, "kaa: no matching entry found, choose one by hand"))).toBe(true)
        expect(isNoEntryFound(failed(404, "online stream provider not found: kaa"))).toBe(false)
        expect(isNoEntryFound(failed(500, "kaa: findEpisodes failed: the site changed"))).toBe(false)
        expect(isNoEntryFound(new Error("Network Error"))).toBe(false)
        expect(isNoEntryFound(null)).toBe(false)
    })

    it("tells a manga source's empty search (core manga.ts) from a failed request", () => {
        const failed = (status: number, error: string) => ({ response: { status, data: { error } } })
        expect(isNoEntryFound(failed(404, "apk-source: no matching entry found, choose one by hand"))).toBe(true)
        expect(isNoEntryFound(failed(404, "manga provider not found: apk-source"))).toBe(false)
        expect(isNoEntryFound(failed(503, "The server is not reachable"))).toBe(false)
        expect(isNoEntryFound({ message: "timeout of 30000ms exceeded" })).toBe(false)
    })
})

describe("matchedTitle", () => {
    it("shows the title of an APK source's match instead of its JSON id", () => {
        expect(matchedTitle(JSON.stringify({ u: "/anime/1", t: "Test Title One" }))).toBe("Test Title One")
    })
    it("keeps plain ids and broken JSON as they are, empty without a match", () => {
        expect(matchedTitle("one-piece-100")).toBe("one-piece-100")
        expect(matchedTitle("{not json")).toBe("{not json")
        expect(matchedTitle(JSON.stringify({ u: "/anime/1" }))).toBe(JSON.stringify({ u: "/anime/1" }))
        expect(matchedTitle(null)).toBe("")
    })
})

describe("stream addon choices", () => {
    const addon = (quality: string, url: string, name: string, description: string) =>
        ({ server: "Addon", url, quality, type: "mp4" as const, headers: {}, subtitles: [], streamName: name, streamDescription: description })
    const streams = [
        addon("1080p", "https://cdn.test/a.mkv", "Addon\n1080p", "Show\n1.4 GB"),
        addon("1080p (2)", "https://cdn.test/b.mkv", "Addon\n1080p", "Show WEB\n900 MB"),
        addon("720p", "https://cdn.test/c.mkv", "Addon\n720p", ""),
    ]

    it("lists every stream in the addon's order with its full texts", () => {
        expect(streamChoices(streams)).toEqual([
            { quality: "1080p", name: "Addon\n1080p", description: "Show\n1.4 GB" },
            { quality: "1080p (2)", name: "Addon\n1080p", description: "Show WEB\n900 MB" },
            { quality: "720p", name: "Addon\n720p", description: "" },
        ])
    })

    it("plays the picked stream, not the first one", () => {
        expect(pickedVideoSource(streams, "Addon", undefined, "1080p (2)")?.url).toBe("https://cdn.test/b.mkv")
        expect(pickedVideoSource(streams, "Addon", "1080p", "720p")?.url).toBe("https://cdn.test/c.mkv")
    })

    it("leaves the sources of other providers as they were", () => {
        const plain: StreamVideo[] = [
            { server: "hd-1", url: "https://p.test/720.m3u8", quality: "720p", type: "m3u8" },
            { server: "hd-1", url: "https://p.test/1080.m3u8", quality: "1080p", type: "m3u8" },
        ]
        expect(streamChoices(plain)).toEqual([])
        for (const quality of [undefined, "720p", "1080p", "auto"])
            expect(pickedVideoSource(plain, "hd-1", quality, undefined)).toBe(chooseVideoSource(plain, "hd-1", quality))
    })
})

describe("carriedStreamPick", () => {
    const choices = [
        { quality: "a2", name: "Addon\n1080p", description: "E02 1080p" },
        { quality: "b2", name: "Addon\n720p", description: "E02 720p" },
    ]
    it("keeps the pick on its own episode and the stream of the same name on the next one", () => {
        const pick = { episode: 1, quality: "b1", name: "Addon\n720p" }
        expect(carriedStreamPick(choices, pick, 1)).toBe("b1")
        expect(carriedStreamPick(choices, pick, 2)).toBe("b2")
    })
    it("gives nothing when no stream has that name, or nothing was picked", () => {
        expect(carriedStreamPick(choices, { episode: 1, quality: "c1", name: "Other\n4K" }, 2)).toBeUndefined()
        expect(carriedStreamPick(choices, null, 2)).toBeUndefined()
    })
})

describe("a stream built anew while it plays", () => {
    const build = (more: Partial<StreamVideo> = {}) => buildOnlineStream({
        url: "https://cdn.example/a.m3u8", server: "s", quality: "auto", type: "m3u8", headers: { Referer: "https://a.example" },
        subtitles: [{ url: "https://cdn.example/en.vtt", language: "English", isDefault: true }], ...more,
    } as StreamVideo, "", "", true)

    it("opens nothing again for more subtitles", () => {
        const playing = build()
        expect(rebuiltStream(playing, build())).toBe(playing)
        const more = rebuiltStream(playing, build({ subtitles: ["en", "de"].map(language => ({ url: `https://cdn.example/${language}.vtt`, language, isDefault: false })) }))
        expect(more.subtitles).toHaveLength(2)
        expect(more.url).toBe(playing.url)
        expect(more.headers).toBe(playing.headers)
    })

    it("takes the new one whole when more than that changed", () => {
        const next = build({ headers: { Referer: "https://b.example" } })
        expect(rebuiltStream(build(), next)).toBe(next)
        expect(rebuiltStream(null, next)).toBe(next)
    })
})
