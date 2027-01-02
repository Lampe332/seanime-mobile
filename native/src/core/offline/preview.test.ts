// geschrieben nach: dem Vertrag der Vorschau (preview.ts) und RFC 9110 (HEAD, Content-Length, Content-Range); erfundene Werte, keine echte Quelle; kein Server-Quelltext

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import type { HttpFetch } from "../anilist/client"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import type { LoaderRequest } from "../download/loader"
import { offlineBatch, offlineSnapshot } from "./offline"
import { offlinePreview, PREVIEW_PATIENCE_MS, SIZES_PATIENCE_MS } from "./preview"
import { samplesOf } from "./size"
import { forgetOfflineService } from "./service"
import type { OfflineEnvironment } from "./types"

const CDN = "https://cdn.example/"

/** What an address answers: its text, its length (HEAD and Range), or `headless`: only a Range request tells it */
type Page = { text?: string, length?: number, headless?: boolean, silent?: boolean }

let pages: Map<string, Page>
let asked: string[]
let queued: LoaderRequest[]
let sources: () => Promise<unknown>
let database: Promise<CoreDatabase> | null = null

const fetchPage: HttpFetch = async (url, options) => {
    const method = options?.method ?? "GET"
    const range = (options?.headers as Record<string, string> | undefined)?.Range
    asked.push(`${method}${range ? ` ${range}` : ""} ${url.replace(CDN, "")}`)
    const page = pages.get(url)
    if (!page) throw new TypeError("Network request failed")
    if (page.silent) return new Promise((_, reject) => options?.signal?.addEventListener("abort", () => reject(new Error("aborted"))))
    const headers: Record<string, string> = {}
    if (range && page.length) headers["content-range"] = `bytes 0-0/${page.length}`
    else if (method === "HEAD" && page.length && !page.headless) headers["content-length"] = String(page.length)
    return { status: range && page.length ? 206 : 200, headers: { get: name => headers[name.toLowerCase()] ?? null }, text: async () => page.text ?? "" }
}

const environment = (): OfflineEnvironment => ({
    core: { fetch: fetchPage, now: () => 1_800_000_000_000, pause: async () => {}, database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => 1_800_000_000_000) },
    device: {
        loader: {
            enqueue: async request => void queued.push(request),
            cancel: async () => {},
            status: async () => null,
            forget: async () => {},
            listen: () => () => {},
        },
        root: "file:///data/user/0/app/files/core-offline",
        removeFolder: async () => {},
        network: async () => ({ known: true, connected: true, metered: false }),
        onNetwork: () => () => {},
    },
    sources: () => sources(),
})

const source = (quality: string, file: string, more: Record<string, unknown> = {}) =>
    ({ server: "First", headers: { Referer: "https://stream.example/" }, url: CDN + file, quality, type: /m3u8/.test(file) ? "m3u8" : "mp4", subtitles: [], ...more })
const offers = (...videoSources: unknown[]) => void (sources = async () => ({ number: 1, videoSources }))
const preview = (more: Record<string, unknown> = {}) =>
    offlinePreview(environment(), { mediaId: 7, provider: "prov", server: "First", dubbed: false, episodeNumber: 1, ...more })
const choices = async () => (await preview()).choices

/** A playlist of `count` segments of four seconds, each of `length` bytes */
function playlist(name: string, count: number, length = 0) {
    const files = Array.from({ length: count }, (_, index) => `${name}-${index}.ts`)
    pages.set(`${CDN}${name}.m3u8`, { text: ["#EXTM3U", "#EXT-X-TARGETDURATION:4", ...files.flatMap(file => ["#EXTINF:4,", file]), "#EXT-X-ENDLIST"].join("\n") })
    for (const file of files) pages.set(CDN + file, { length })
}
const master = (...lines: string[]) => void pages.set(`${CDN}main.m3u8`, { text: ["#EXTM3U", ...lines].join("\n") })

beforeEach(async () => {
    await forgetOfflineService()
    forgetDatabases()
    database = null
    pages = new Map()
    asked = []
    queued = []
})
afterEach(async () => {
    vi.useRealTimers()
    await forgetOfflineService()
})

describe("the preview of files", () => {
    it("names every height of the server with its size, and loads none", async () => {
        offers(source("480p", "480.mp4"), source("1080p", "1080.mp4", { subtitles: [{ url: `${CDN}en.vtt`, language: "English", isDefault: true }] }), source("720p", "other.mp4", { server: "Second" }))
        pages.set(`${CDN}1080.mp4`, { length: 306_000_000 }).set(`${CDN}480.mp4`, { length: 120_000_000 })
        expect(await choices()).toEqual([{ height: 1080, bytes: 306_000_000, subtitled: true }, { height: 480, bytes: 120_000_000, subtitled: false }])
        expect(asked.filter(line => line.startsWith("GET") && !line.includes("bytes=0-0"))).toEqual([])
    })

    it("asks for one byte where HEAD names no length, and has no size when that names none", async () => {
        offers(source("1080p", "1080.mp4"), source("720p", "720.mp4"))
        pages.set(`${CDN}1080.mp4`, { length: 306_000_000, headless: true }).set(`${CDN}720.mp4`, {})
        expect(await choices()).toEqual([{ height: 1080, bytes: 306_000_000, subtitled: false }, { height: 720, bytes: null, subtitled: false }])
    })

    it("names a height once, by the source a download takes, and a lone file without a name as it is", async () => {
        offers(source("1080p", "first.mp4"), source("1072p", "second.mp4"))
        pages.set(`${CDN}first.mp4`, { length: 300 }).set(`${CDN}second.mp4`, { length: 200 })
        expect(await choices()).toEqual([{ height: 1080, bytes: 300, subtitled: false }])
        offers(source("auto", "first.mp4"))
        expect(await choices()).toEqual([{ height: 0, bytes: 300, subtitled: false }])
    })
})

describe("the preview of a playlist", () => {
    it("measures 24 segments and two of the sound for each height, and counts them up", async () => {
        offers(source("auto", "main.m3u8"))
        master(`#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Japanese",LANGUAGE="ja",DEFAULT=YES,URI="sound.m3u8"`,
            `#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=640x360,AUDIO="a"`, "low.m3u8",
            `#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,AUDIO="a"`, "high.m3u8")
        playlist("low", 100, 400_000)
        playlist("high", 100, 2_000_000)
        playlist("sound", 50, 60_000)
        expect(await choices()).toEqual([{ height: 1080, bytes: 203_000_000, subtitled: false }, { height: 360, bytes: 43_000_000, subtitled: false }])
        expect(asked.filter(line => /low-\d+\.ts/.test(line))).toHaveLength(24)
        expect(asked.filter(line => line.includes(".ts") && !line.startsWith("HEAD"))).toEqual([])
    })

    it("knows the exact size from byte ranges without asking", async () => {
        offers(source("720p", "ranges.m3u8"))
        pages.set(`${CDN}ranges.m3u8`, { text: "#EXTM3U\n#EXTINF:4,\n#EXT-X-BYTERANGE:1000@0\nall.ts\n#EXTINF:4,\n#EXT-X-BYTERANGE:3000@1000\nall.ts\n#EXT-X-ENDLIST" })
        expect(await choices()).toEqual([{ height: 720, bytes: 4000, subtitled: false }])
        expect(asked.filter(line => line.includes("all.ts"))).toEqual([])
    })

    it("goes by the average data rate when no segment tells its length, else it has no size", async () => {
        offers(source("auto", "main.m3u8"))
        playlist("a", 100)
        master("#EXT-X-STREAM-INF:BANDWIDTH=5000000,AVERAGE-BANDWIDTH=2000000,RESOLUTION=1280x720", "a.m3u8")
        expect(await choices()).toEqual([{ height: 720, bytes: 100_000_000, subtitled: false }])
        // an average that fits the segments is exact, one that is far off is none
        playlist("a", 100, 1_200_000)
        expect((await choices())[0]!.bytes).toBe(100_000_000)
        playlist("a", 100, 2_500_000)
        expect((await choices())[0]!.bytes).toBe(250_000_000)
        playlist("a", 100)
        master("#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1280x720", "a.m3u8")
        expect(await choices()).toEqual([{ height: 720, bytes: null, subtitled: false }])
    })

    it("adds a separate sound the average leaves out, and not one it has in it", async () => {
        offers(source("auto", "main.m3u8"))
        const withAverage = (average: number) => master(`#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Japanese",LANGUAGE="ja",DEFAULT=YES,URI="sound.m3u8"`,
            `#EXT-X-STREAM-INF:BANDWIDTH=5000000,AVERAGE-BANDWIDTH=${average},RESOLUTION=1280x720,AUDIO="a"`, "a.m3u8")
        // 400 s: 110 MB of picture by the samples, 40 MB of sound
        playlist("a", 100, 1_100_000)
        playlist("sound", 50, 800_000)
        withAverage(2_000_000)
        expect((await choices())[0]!.bytes).toBe(140_000_000)
        withAverage(2_900_000)
        expect((await choices())[0]!.bytes).toBe(145_000_000)
    })

    it("names the heights behind an unnamed main playlist beside the named ones, and passes over one that stays silent", async () => {
        offers(source("1080p", "1080.mp4"), source("auto", "main.m3u8"))
        pages.set(`${CDN}1080.mp4`, { length: 1000 })
        playlist("low", 10, 10)
        master("#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=640x360", "low.m3u8")
        expect(await choices()).toEqual([{ height: 1080, bytes: 1000, subtitled: false }, { height: 360, bytes: 100, subtitled: false }])
        pages.delete(`${CDN}main.m3u8`)
        expect(await choices()).toEqual([{ height: 1080, bytes: 1000, subtitled: false }])
    })

    it("spreads its samples and leaves out the ends", () => {
        expect(samplesOf(Array.from({ length: 100 }, (_, index) => index), 4)).toEqual([12, 37, 62, 87])
        expect(samplesOf([1, 2], 4)).toEqual([1, 2])
    })
})

describe("the preview and the download", () => {
    it("names what the download then really loads, and queues nothing itself", async () => {
        offers(source("auto", "main.m3u8"))
        master("#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=854x480", "low.m3u8", "#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080", "high.m3u8")
        playlist("low", 10, 1000)
        playlist("high", 10, 5000)
        expect((await choices()).map(choice => choice.height)).toEqual([1080, 480])
        expect(queued).toEqual([])
        expect((await offlineSnapshot(environment())).items).toEqual([])

        await offlineBatch(environment(), { mediaId: 7, provider: "prov", server: "First", dubbed: false, quality: "480p", title: "Some anime", coverUrl: "", bannerUrl: "", episodes: [{ number: 1, title: "", image: "", description: "" }] })
        await vi.waitFor(() => expect(queued).toHaveLength(1))
        expect((await offlineSnapshot(environment())).items[0]!.quality).toBe("480p")
    })

    it("fails when the source takes too long, and leaves a size open that does not come", async () => {
        offers(source("1080p", "1080.mp4"))
        pages.set(`${CDN}1080.mp4`, { length: 1000 })
        await preview()
        vi.useFakeTimers()
        sources = () => new Promise(() => {})
        const failed = expect(preview()).rejects.toMatchObject({ status: 504 })
        await vi.advanceTimersByTimeAsync(PREVIEW_PATIENCE_MS)
        await failed

        offers(source("1080p", "1080.mp4"), source("720p", "slow.mp4"))
        pages.set(`${CDN}slow.mp4`, { silent: true })
        const partial = preview()
        await vi.advanceTimersByTimeAsync(SIZES_PATIENCE_MS)
        expect(await partial).toEqual({ choices: [{ height: 1080, bytes: 1000, subtitled: false }, { height: 720, bytes: null, subtitled: false }] })
    })

    it("refuses a request that names no episode", async () => {
        offers(source("1080p", "1080.mp4"))
        await expect(preview({ mediaId: 0 })).rejects.toMatchObject({ status: 400 })
        await expect(preview({ provider: "" })).rejects.toMatchObject({ status: 400 })
        await expect(preview({ episodeNumber: "1" })).rejects.toMatchObject({ status: 400 })
    })
})
