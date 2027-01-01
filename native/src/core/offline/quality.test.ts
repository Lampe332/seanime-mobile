// geschrieben nach: den Regeln in quality.ts (Wahl der Quelle und was ihr Name über die Höhe sagt); erfundene Werte, kein Server-Quelltext

import { describe, expect, it } from "vitest"
import { chooseSource, heightOf, isHls, sourcesInOrder, sureQuality } from "./quality"

const source = (quality: string, type = "mp4", server = "First") => ({ server, quality, type, url: `https://cdn.example/${type}` })

describe("the quality of a source", () => {
    it("reads the height a label names, and only a height", () => {
        expect(["1080p", "Sub - 480p", "480P HLS", "1280x720", " 720 ", "1080p60", "Addon 5.1 2160p 1234 MB"].map(heightOf)).toEqual([1080, 480, 480, 720, 720, 1080, 2160])
        expect(["", "auto", "Default", "1234 MB", "S01E100"].map(heightOf)).toEqual([0, 0, 0, 0, 0])
    })

    it("names the other sources a download may take, never one of another language", () => {
        const named = (server: string, url: string, audioLanguages?: string[]) => ({ server, url, quality: "1080p", type: "mp4", audioLanguages })
        const urls = (sources: ReturnType<typeof named>[], server: string) => sourcesInOrder(sources, server, "1080p").map(source => source.url)
        expect(urls([named("English", "e", ["en"]), named("German", "a", ["de"]), named("German", "b", ["de"])], "German")).toEqual(["a", "b"])
        expect(urls([named("First", "a"), named("Second", "b")], "Second")).toEqual(["b", "a"])
        expect(urls([], "First")).toEqual([])
    })

    it("takes label, height, auto, then the nearest height, of the wanted server when it has one", () => {
        const labels = (wanted: string, ...qualities: string[]) => chooseSource(qualities.map(quality => source(quality)), "First", wanted)?.quality
        expect(labels("480p", "Sub - 480p", "480p")).toBe("480p")
        expect(labels("480p", "auto", "Sub - 480p")).toBe("Sub - 480p")
        expect(labels("480p", "1080p", "auto")).toBe("auto")
        expect(labels("480p", "1080p", "360p", "240p")).toBe("360p")
        expect(labels("480p", "1080p", "720p")).toBe("720p")
        // a height named beside "default" is that height, not an "auto" (360p wanted, 1080p loaded)
        expect(labels("360p", "1080p (default)", "480p")).toBe("480p")
        expect(labels("360p", "1080p", "720p")).toBe("720p")
        expect(labels("Auto", "720p", "1080p (default)")).toBe("1080p (default)")
        expect(labels("480p", "Stream")).toBe("Stream")
        expect(labels("Auto", "720p", "1080p")).toBe("720p")
        expect(labels("480p")).toBeUndefined()
        expect(chooseSource([source("480p", "mp4", "Second"), source("1080p")], "First", "480p")?.quality).toBe("1080p")
        expect(chooseSource([source("480p", "mp4", "Second")], "First", "480p")?.server).toBe("Second")
    })

    it("knows an HLS address by its type or by the playlist it names, wherever that stands", () => {
        const known = (url: string, type = "unknown") => isHls({ url, type })
        expect([known("https://a.example/x", "m3u8"), known("https://a.example/x", "hls"), known("https://a.example/i.M3U8?t=1"), known("https://a.example/proxy?url=https%3A%2F%2Fb%2Fi.m3u8%3Ft%3D1", "mp4"), known("https://a.example/i.m3u8/play")]).toEqual([true, true, true, true, true])
        expect([known("https://a.example/x"), known("https://a.example/x.mp4?from=i.m3u8"), known("https://a.example/m3u8", "mp4")]).toEqual([false, false, false])
    })

    it("is sure only where the label tells what will be loaded", () => {
        expect(sureQuality([source("1080p")], "First", "480p")).toBe("1080p")
        expect(sureQuality([source("480p", "m3u8")], "First", "480p")).toBe("480p")
        // the address may hold a 480p stream as well
        expect(sureQuality([source("1080p", "m3u8")], "First", "480p")).toBeNull()
        expect(sureQuality([source("auto")], "First", "480p")).toBeNull()
        expect(sureQuality([], "First", "480p")).toBeNull()
    })
})
