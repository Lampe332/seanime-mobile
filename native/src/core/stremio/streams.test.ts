// geschrieben nach: öffentliche Doku des Stremio-Addon-SDK (https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/responses/stream.md: Felder des Stream-Objekts); alle Werte erfunden

import { describe, expect, it } from "vitest"
import { STREAMS_MAX, addonErrorOf, sourcesOfStreams } from "./streams"

const HASH = "ab".repeat(20)

describe("sourcesOfStreams", () => {
    it("reads mp4, m3u8 and unknown links in the addon's order", () => {
        const { videoSources, torrents } = sourcesOfStreams([
            { name: "Addon\n1080p", description: "Show - 05\nGroup", url: "https://cdn.test/v/05.mkv?token=x" },
            { name: "720p", title: "Show 05 HLS", url: "https://cdn.test/hls/master.m3u8" },
            { name: "Debrid 2160p", url: "https://cdn.test/dl/abc", behaviorHints: { filename: "Show - 05.mp4" } },
            { name: "Other", url: "https://cdn.test/play/abc" },
        ], "Test Addon")
        expect(torrents).toEqual([])
        expect(videoSources.map(source => [source.type, source.quality])).toEqual([["mp4", "1080p"], ["m3u8", "720p"], ["mp4", "2160p"], ["unknown", "Other"]])
        expect(videoSources[0]).toMatchObject({ server: "Test Addon", label: "Show - 05", headers: {}, subtitles: [] })
        expect(videoSources[3].label).toBeUndefined()
    })

    it("takes the headers of proxyHeaders.request, text values only, and the subtitles", () => {
        const [source] = sourcesOfStreams([{
            url: "https://cdn.test/a.mp4",
            behaviorHints: { proxyHeaders: { request: { Referer: "https://site.test/", "X-Count": 3 }, response: { "X-R": "y" } } },
            subtitles: [{ id: "1", url: "https://cdn.test/a.srt", lang: "eng" }, { id: "2", url: "file:///x.srt", lang: "ger" }],
        }], "Test Addon").videoSources
        expect(source.headers).toEqual({ Referer: "https://site.test/" })
        expect(source.subtitles).toEqual([{ url: "https://cdn.test/a.srt", language: "eng", isDefault: false }])
    })

    it("puts infoHash and magnet links into torrents with fileIdx", () => {
        const { videoSources, torrents } = sourcesOfStreams([
            { name: "P2P\n1080p", title: "Show - 05.mkv", infoHash: HASH.toUpperCase(), fileIdx: 3, sources: ["tracker:udp://tracker.test:80", "dht:" + HASH] },
            { name: "Magnet", url: `magnet:?xt=urn:btih:${"cd".repeat(20)}&tr=${encodeURIComponent("udp://t.test:1")}` },
        ], "Test Addon")
        expect(videoSources).toEqual([])
        expect(torrents).toEqual([
            { infoHash: HASH, fileIndex: 3, name: "P2P", title: "Show - 05.mkv", trackers: ["udp://tracker.test:80"] },
            { infoHash: "cd".repeat(20), fileIndex: null, name: "Magnet", title: "", trackers: ["udp://t.test:1"] },
        ])
    })

    it("leaves out ytId, externalUrl, nzbUrl and what is no stream", () => {
        const { videoSources, torrents } = sourcesOfStreams([
            { name: "Trailer", ytId: "abc123" },
            { name: "Web", externalUrl: "https://site.test/watch" },
            { name: "Usenet", nzbUrl: "https://nzb.test/x.nzb" },
            { name: "Bad", url: "ftp://cdn.test/a.mp4" },
            "not a stream",
            null,
            { name: "Good", url: "https://cdn.test/a.mp4" },
        ], "Test Addon")
        expect(torrents).toEqual([])
        expect(videoSources.map(source => source.quality)).toEqual(["Good"])
    })

    it("reads at most 200 streams", () => {
        const streams = Array.from({ length: STREAMS_MAX + 50 }, (_, index) => ({ name: `S${index}`, url: `https://cdn.test/${index}.mp4` }))
        const { videoSources } = sourcesOfStreams(streams, "Test Addon")
        expect(videoSources).toHaveLength(200)
        expect(videoSources[0].quality).toBe("S0")
        expect(videoSources[199].quality).toBe("S199")
    })
})

describe("sourcesOfStreams full texts", () => {
    it("keeps every line of name and description and the addon's order", () => {
        const { videoSources } = sourcesOfStreams([
            { name: "[RD+] Addon\n1080p ", description: "Show S01E05\n💾 1.4 GB 👤 12\n🌐 Japanese | English\n", url: "https://cdn.test/a.mkv" },
            { name: "[RD+] Addon\n1080p", title: "Show S01E05 WEB\r\n💾 900 MB", url: "https://cdn.test/b.mp4" },
            { name: "Addon\n720p", url: "https://cdn.test/c.m3u8" },
        ], "Addon")
        expect(videoSources.map(source => source.url)).toEqual(["https://cdn.test/a.mkv", "https://cdn.test/b.mp4", "https://cdn.test/c.m3u8"])
        expect(videoSources.map(source => [source.streamName, source.streamDescription])).toEqual([
            ["[RD+] Addon\n1080p", "Show S01E05\n💾 1.4 GB 👤 12\n🌐 Japanese | English"],
            ["[RD+] Addon\n1080p", "Show S01E05 WEB\n💾 900 MB"],
            ["Addon\n720p", ""],
        ])
        expect(videoSources.map(source => source.quality)).toEqual(["1080p", "1080p (2)", "720p"])
    })

    it("keeps the torrents' short name", () => {
        const { torrents } = sourcesOfStreams([{ name: "Addon\n1080p", description: "Show\n1 GB", infoHash: HASH }], "Addon")
        expect(torrents[0]).toMatchObject({ name: "Addon", title: "Show\n1 GB" })
    })
})

describe("addonErrorOf", () => {
    const note = (name: string, description: string, more = {}) => ({ name, description, externalUrl: "https://github.test/addon", ...more })

    it("reads the errors of AIOStreams by their mark or their streamData type", () => {
        expect(addonErrorOf([note("[❌] Torrentio", "Invalid API key")])).toBe("Torrentio: Invalid API key")
        expect(addonErrorOf([note("❌ No debrid services", "Add one first")])).toBe("No debrid services: Add one first")
        expect(addonErrorOf([note("Proxifier Error", "Not reachable", { streamData: { type: "error" } })])).toBe("Proxifier Error: Not reachable")
    })

    it("takes notes, statistics and advertising for no error", () => {
        expect(addonErrorOf([
            note("🔍 Removal Reasons", "❌ 12 removed"),
            note("⏱️ Pipeline Timing", "Torrentio | ❌ Error", { streamData: { type: "statistic" } }),
            note("Support us", "Donate today"),
            { name: "[❌] Trailer", ytId: "abc" },
            null,
        ])).toBeNull()
    })

    it("cuts to three lines without repeats", () => {
        const failed = [1, 2, 2, 3, 4].map(n => note(`[❌] Source ${n}`, "Timed out"))
        expect(addonErrorOf(failed)).toBe("Source 1: Timed out\nSource 2: Timed out\nSource 3: Timed out")
        expect(addonErrorOf([note("[❌] A", "word ".repeat(200))])!.length).toBeLessThanOrEqual(160)
    })

    it("leaves out links, hosts, control characters and what looks like a key", () => {
        const secrets = ["https://addon.test/SECRETa/manifest.json", "addon.test/SECRETb", "192.168.1.5:8080", "me@mail.test", "apikey=SECRETc", '"token":"SECRETd"', "Bearer SECRETe",
            "password: SECRET7f", "0f8fad5b-d9cb-469f-a165-70867728950e", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcDEF123", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abc123def456"]
        for (const secret of secrets) expect(addonErrorOf([note("[❌] Addon", `Failed ${secret} again`)]), secret).toMatch(/^Addon: Failed [^A-Z0-9@]*again$/)
        expect(addonErrorOf([note("[❌] Ad\u202edon", "Bad\u0007 \u001b answer")])).toBe("Addon: Bad answer")
        expect(addonErrorOf([note("[❌]", "https://addon.test/x")])).toBeNull()
    })

    it("keeps ordinary error sentences readable", () => {
        expect(addonErrorOf([note("[❌] Comet", "Invalid API key: please check your settings (status 401)")])).toBe("Comet: Invalid API key: please check your settings (status 401)")
    })
})
