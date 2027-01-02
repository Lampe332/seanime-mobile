// geschrieben nach: den App-Typen MobileOffline_* (native/src/api/types: Form von Snapshot, Item und Ereignis), dem Vertrag des Laders (download/loader.ts) und docs/EIGENER-KERN.md §4o (Phase 4b-B: Warteschlange, Zustände, Fehlerklassen, WLAN-Regel, Fortsetzen); erfundene Werte, keine echte Quelle; kein Server-Quelltext

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import type { SavedMediaItem, SavedMediaOverview } from "@/api/types"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import type { HttpFetch } from "../anilist/client"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { offlineItems } from "../database/schema"
import type { LoaderEvent, LoaderRequest, LoaderStatus } from "../download/loader"
import { CoreError } from "../errors"
import { type CoreEvent, onCoreEvent } from "../events"
import { matchCoreRoute } from "../registry"
import { patchAppSwitches } from "../settings/incognito"
import { firstStart } from "../settings/settings"
import { AT_ONCE, LONGEST_WAIT_MS, RETRY_PAUSES_MS } from "./queue"
import { OFFLINE_EVENT, OFFLINE_FAILURES, type OfflineDevice, type OfflineEnvironment, type OfflineNetwork } from "./types"
import { forgetOfflineService, offlineFileAddress } from "./service"
import { offlineAction, offlineBatch, offlineDownload, offlineNetwork, offlinePosition, offlineSnapshot, setOfflineSettings } from "./offline"

const ROOT = "file:///data/user/0/app/files/core-offline"
const WIFI: OfflineNetwork = { known: true, connected: true, metered: false }
const MOBILE: OfflineNetwork = { known: true, connected: true, metered: true }

/** The device after the contract, steered by the test: it notes what the core asks of the loader and sends what the test says */
function testDevice() {
    const listeners = new Set<(event: LoaderEvent) => void>()
    const networkListeners = new Set<(network: OfflineNetwork) => void>()
    const state = {
        calls: [] as string[],
        requests: [] as LoaderRequest[],
        statuses: new Map<string, LoaderStatus>(),
        removed: [] as string[],
        network: WIFI,
        send: (event: LoaderEvent) => listeners.forEach(listener => listener(event)),
        setNetwork(network: OfflineNetwork) {
            state.network = network
            networkListeners.forEach(listener => listener(network))
        },
    }
    const device: OfflineDevice = {
        loader: {
            enqueue: async request => {
                state.requests.push(request)
                state.calls.push(`enqueue ${request.id}`)
            },
            cancel: async id => void state.calls.push(`cancel ${id}`),
            status: async id => state.statuses.get(id) ?? null,
            forget: async id => void state.calls.push(`forget ${id}`),
            listen: listener => {
                listeners.add(listener)
                return () => void listeners.delete(listener)
            },
        },
        root: ROOT,
        removeFolder: async address => void state.removed.push(address),
        network: async () => state.network,
        onNetwork: listener => {
            networkListeners.add(listener)
            return () => void networkListeners.delete(listener)
        },
    }
    return { ...state, state, device }
}

let now = 1_800_000_000_000
let database: Promise<CoreDatabase> | null = null
let t: ReturnType<typeof testDevice>
/** What the sources answer: an address's playlist, a status, or nothing (the connection fails) */
let pages: Map<string, string | number>
/** The Content-Type of an address, where a test needs one */
let kinds: Map<string, string>
/** The Content-Range of an address whose source gives single pieces */
let pieces: Map<string, string>
let asked: { episodeNumber: number, refresh: boolean }[]
/** Another answer of the provider than the usual sources; null: the usual ones */
let answer: ((episodeNumber: number) => Promise<unknown>) | null
let events: CoreEvent[]
let endEvents = () => {}

const fetchPage: HttpFetch = async (url, options) => {
    const page = pages.get(url)
    const piece = (options?.headers as Record<string, string> | undefined)?.Range ? pieces.get(url) : undefined
    if (piece) return { status: 206, headers: { get: name => name.toLowerCase() === "content-range" ? piece : null }, text: async () => "" }
    if (page === undefined) throw new TypeError("Network request failed")
    return { status: typeof page === "number" ? page : 200, headers: { get: name => name.toLowerCase() === "content-type" ? kinds.get(url) ?? null : null }, text: async () => (typeof page === "number" ? "" : page) }
}

function environment(): OfflineEnvironment {
    return {
        core: { fetch: fetchPage, now: () => now, pause: async () => {}, database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => now) },
        device: t.device,
        sources: async request => {
            asked.push({ episodeNumber: request.episodeNumber, refresh: request.refresh })
            if (answer) return answer(request.episodeNumber)
            if (request.episodeNumber === 99) throw new CoreError("prov: episode 99 not found", 404)
            return {
                number: request.episodeNumber,
                videoSources: [
                    { server: "Second", headers: {}, url: `https://second.example/${request.episodeNumber}.mp4`, quality: "auto", type: "mp4", subtitles: [] },
                    { server: "First", headers: { Referer: "https://stream.example/" }, url: `https://cdn.example/${request.episodeNumber}-720.mp4`, quality: "720p", type: "mp4", subtitles: [] },
                    { server: "First", headers: { Referer: "https://stream.example/" }, url: `https://cdn.example/${request.episodeNumber}.mp4`, quality: "auto", type: "mp4",
                        subtitles: [{ url: "https://cdn.example/en.vtt", language: "English", isDefault: true }, { url: "https://cdn.example/de.ass?x=1", language: "German", isDefault: false }] },
                ],
            }
        },
    }
}

const batch = (episodes: number[], more: Record<string, unknown> = {}) => ({
    mediaId: 105333, provider: "prov", dubbed: false, quality: "Auto", server: "First", title: "Some anime", coverUrl: "https://img.example/cover.jpg", bannerUrl: "",
    episodes: episodes.map(number => ({ number, title: `Title ${number}`, image: "", description: "" })), ...more,
})

const direct = (more: Record<string, unknown> = {}) => ({
    key: "", url: "https://cdn.example/direct.mp4", type: "mp4", headers: { Referer: "https://stream.example/" }, subtitles: [], mediaId: 7, episode: "3", dubbed: false,
    quality: "auto", title: "Other anime", coverUrl: "", bannerUrl: "", episodeTitle: "", episodeImageUrl: "", episodeDescription: "", ...more,
})

const itemOf = async (id: string) => (await offlineSnapshot(environment())).items.find(item => item.id === id)
const statusOf = async (id: string) => (await itemOf(id))?.status
const reaches = (id: string, status: string) => vi.waitFor(async () => expect(await statusOf(id)).toBe(status))
/** What the queue does on its own after an event has had its turn */
const settled = () => new Promise(resolve => setTimeout(resolve, 30))
/** A request that looks at the queue again, as any change of it does */
const lookAgain = () => offlineBatch(environment(), batch([]))
const failedEvent = (id: string, kind: "CONNECTION" | "STORAGE_FULL" | "SOURCE_REFUSED" | "CANCELLED" | "UNKNOWN", httpStatus: number | null = null): LoaderEvent => ({ type: "failed", id, kind, httpStatus, message: `${kind} happened` })

beforeEach(async () => {
    await forgetOfflineService()
    forgetDatabases()
    database = null
    now = 1_800_000_000_000
    t = testDevice()
    pages = new Map()
    kinds = new Map()
    pieces = new Map()
    asked = []
    answer = null
    events = []
    endEvents = onCoreEvent(event => void events.push(event))
})

afterEach(async () => {
    endEvents()
    await forgetOfflineService()
})

/** Every field of the app's type; true: the app's type demands it */
const ITEM_FORM = {
    id: true, key: true, status: true, ready: true, mediaId: true, provider: true, episode: true, dubbed: true, quality: true, server: true, audioLanguage: true,
    progress: true, bytes: true, size: false, position: true, failure: false, error: false, files: true, order: true, title: false, description: false, genres: false, year: false,
    format: false, totalEpisodes: false, duration: false, score: false, coverUrl: false, bannerUrl: false, episodeTitle: false, episodeImageUrl: false,
    episodeDescription: false, airDate: false, coverAsset: false, bannerAsset: false, episodeImageAsset: false, metadataSaved: true,
} satisfies Record<keyof SavedMediaItem, boolean>

function expectItemForm(item: object) {
    const form: Record<string, boolean> = ITEM_FORM
    expect(Object.keys(item).filter(key => !(key in form)), "fields the app does not know").toEqual([])
    expect(Object.keys(form).filter(key => form[key] && !(key in item)), "fields the app demands").toEqual([])
}

describe("the form of the answers", () => {
    it("is the one the screens know: snapshot, item and the event with the whole snapshot", async () => {
        const item: SavedMediaItem = await offlineDownload(environment(), direct({ title: "Other anime", episodeTitle: "The third" }))
        expectItemForm(item)
        // its turn has come at once: the queue was empty
        expect(["queued", "resolving"]).toContain(item.status)
        expect(item).toMatchObject({ id: "7-3-sub", key: "7-3-sub", ready: false, mediaId: 7, episode: "3", dubbed: false, progress: 0, bytes: 0, position: 0, files: {}, order: 1, title: "Other anime", episodeTitle: "The third", metadataSaved: false })
        await reaches("7-3-sub", "downloading")
        const snapshot: SavedMediaOverview = await offlineSnapshot(environment())
        expect(Object.keys(snapshot).sort()).toEqual(["items", "network", "waiting", "wifiOnly"])
        expect(snapshot).toMatchObject({ wifiOnly: false, network: { known: true, connected: true, metered: false }, waiting: "" })
        for (const entry of snapshot.items ?? []) expectItemForm(entry)

        await vi.waitFor(() => expect(events.some(event => event.type === OFFLINE_EVENT && (event.payload as SavedMediaOverview).items?.[0]?.status === "downloading")).toBe(true))
        const last = events.filter(event => event.type === OFFLINE_EVENT).at(-1)!.payload as SavedMediaOverview
        expect(last).toEqual(JSON.parse(JSON.stringify(snapshot)))
        expect(OFFLINE_EVENT).toBe("mobile-offline-updated")
        expect([...OFFLINE_FAILURES].sort()).toEqual(["CONNECTION", "SOURCE_REFUSED", "SOURCE_UNAVAILABLE", "STORAGE_FULL", "UNKNOWN"])
    })

    it("are the interfaces of the area offline", () => {
        for (const [method, endpoint] of [["GET", "snapshot"], ["POST", "batch"], ["POST", "download"], ["POST", "action"], ["POST", "settings"], ["POST", "position"], ["POST", "network"], ["POST", "preview"]]) {
            expect(matchCoreRoute(method!, `/api/v1/mobile-offline/${endpoint}`)?.route.area, endpoint).toBe("offline")
        }
    })

    it("gives the player the file itself once the core looked at its downloads", async () => {
        await offlineSnapshot(environment())
        expect(offlineFileAddress("7-3-sub", "video.ts")).toBe(`${ROOT}/episodes/7-3-sub/video.ts`)
    })
})

describe("the queue", () => {
    it("keeps the order, loads at most a few at once and gives a free place to the next", async () => {
        expect(await offlineBatch(environment(), batch([3, 1, 2, 4]))).toBe(4)
        await vi.waitFor(() => expect(t.requests).toHaveLength(AT_ONCE))
        const snapshot = await offlineSnapshot(environment())
        expect(snapshot.items.map(item => [item.episode, item.order, item.status])).toEqual([["3", 1, "downloading"], ["1", 2, "downloading"], ["2", 3, "queued"], ["4", 4, "queued"]])
        expect(asked.map(request => request.episodeNumber)).toEqual([3, 1])
        // already there: not queued twice, whoever asks
        expect(await offlineBatch(environment(), batch([1, 2, 5]))).toBe(1)

        t.send({ type: "progress", id: "105333-3-sub", bytes: 4096, total: null, fraction: 0.25 })
        expect(await itemOf("105333-3-sub")).toMatchObject({ progress: 0.25, bytes: 4096 })
        t.send({ type: "done", id: "105333-3-sub", bytes: 9000, resumedFrom: 0 })
        await reaches("105333-3-sub", "ready")
        expect(await itemOf("105333-3-sub")).toMatchObject({ ready: true, progress: 1, bytes: 9000, files: { video: "video.mp4" } })
        await reaches("105333-2-sub", "downloading")
        expect(await statusOf("105333-4-sub")).toBe("queued")
        expect(t.calls).toContain("forget 105333-3-sub")
    })

    it("asks the provider for the wanted server and quality and hands the loader one request per episode", async () => {
        // without the anime's pictures: they are side files of the request and have their own test (background.test.ts)
        await offlineBatch(environment(), batch([1], { coverUrl: "" }))
        await vi.waitFor(() => expect(t.requests).toHaveLength(1))
        const folder = `${ROOT}/episodes/105333-1-sub`
        expect(t.requests[0]).toEqual({
            id: "105333-1-sub",
            url: "https://cdn.example/en.vtt",
            headers: { Referer: "https://stream.example/" },
            path: `${folder}/video.mp4`,
            title: "Some anime · Episode 1",
            continueParts: true,
            parts: [
                { url: "https://cdn.example/en.vtt", path: `${folder}/subtitle-0.vtt`, weight: 0, extra: true, headers: { Referer: "https://stream.example/" } },
                { url: "https://cdn.example/de.ass?x=1", path: `${folder}/subtitle-1.ass`, weight: 0, extra: true, headers: { Referer: "https://stream.example/" } },
                { url: "https://cdn.example/1.mp4", path: `${folder}/video.mp4` },
            ],
        })
        await reaches("105333-1-sub", "downloading")
        expect((await itemOf("105333-1-sub"))?.files).toEqual({
            video: "video.mp4",
            subtitles: [
                { file: "subtitle-0.vtt", language: "English", label: "English", default: true, mime: "text/vtt" },
                { file: "subtitle-1.ass", language: "German", label: "German", default: false, mime: "text/x-ssa" },
            ],
        })
        // a named quality, a server the provider does not have: the provider's sources as they are
        await offlineBatch(environment(), batch([2], { quality: "720p" }))
        await offlineAction(environment(), { id: "105333-1-sub", action: "remove" })
        await offlineBatch(environment(), batch([3], { server: "Gone" }))
        await vi.waitFor(() => expect(t.requests).toHaveLength(3))
        // the last part of the episode itself; behind it only the anime's picture, a side file
        const lastOwn = (request: LoaderRequest) => request.parts!.filter(part => !part.extra).at(-1)!.url
        expect(lastOwn(t.requests[1]!)).toBe("https://cdn.example/2-720.mp4")
        expect(lastOwn(t.requests[2]!)).toBe("https://second.example/3.mp4")
        expect(t.requests[1]!.parts!.at(-1)).toEqual({ url: "https://img.example/cover.jpg", path: `${ROOT}/artwork/105333-2-sub-cover.jpg`, weight: 0, extra: true })
    })

    it("reads an HLS source: best stream, its own sound, the parts of both for one run", async () => {
        const master = "https://cdn.example/ep/master.m3u8"
        pages.set(master, ["#EXTM3U", `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Japanese",LANGUAGE="ja",DEFAULT=YES,URI="audio/index.m3u8"`,
            `#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=640x360,AUDIO="a"`, "360/index.m3u8",
            `#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,AUDIO="a"`, "1080/index.m3u8"].join("\n"))
        pages.set("https://cdn.example/ep/1080/index.m3u8", ["#EXTM3U", `#EXT-X-KEY:METHOD=AES-128,URI="key.bin"`, "#EXTINF:4,", "000.jpg", "#EXTINF:4,", "001.jpg", "#EXT-X-ENDLIST"].join("\n"))
        pages.set("https://cdn.example/ep/audio/index.m3u8", ["#EXTM3U", "#EXTINF:4,", "a0.aac", "#EXTINF:4,", "a1.aac", "#EXT-X-ENDLIST"].join("\n"))
        await offlineDownload(environment(), direct({ url: master, type: "m3u8", quality: "Auto" }))
        await reaches("7-3-sub", "downloading")
        const folder = `${ROOT}/episodes/7-3-sub`
        expect(t.requests[0]).toMatchObject({ path: `${folder}/video.ts`, continueParts: true, headers: { Referer: "https://stream.example/" } })
        expect(t.requests[0]!.parts).toEqual([
            { url: "https://cdn.example/ep/1080/000.jpg", path: `${folder}/video.ts`, key: { url: "https://cdn.example/ep/1080/key.bin", iv: "0".repeat(32) } },
            { url: "https://cdn.example/ep/1080/001.jpg", path: `${folder}/video.ts`, key: { url: "https://cdn.example/ep/1080/key.bin", iv: "0".repeat(31) + "1" } },
            { url: "https://cdn.example/ep/audio/a0.aac", path: `${folder}/audio.aac` },
            { url: "https://cdn.example/ep/audio/a1.aac", path: `${folder}/audio.aac` },
        ])
        expect((await itemOf("7-3-sub"))?.files).toEqual({ video: "video.ts", audio: "audio.aac" })
    })

    it("tells how big the whole episode gets, its own sound included, beside the download", async () => {
        const master = "https://cdn.example/ep/master.m3u8"
        pages.set(master, ["#EXTM3U", `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="English",LANGUAGE="en",DEFAULT=YES,URI="audio.m3u8"`,
            `#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=854x480,AUDIO="a"`, "480.m3u8"].join("\n"))
        pages.set("https://cdn.example/ep/480.m3u8", ["#EXTM3U", "#EXTINF:4,", "#EXT-X-BYTERANGE:2000@0", "v.ts", "#EXTINF:4,", "#EXT-X-BYTERANGE:1000@2000", "v.ts", "#EXT-X-ENDLIST"].join("\n"))
        pages.set("https://cdn.example/ep/audio.m3u8", ["#EXTM3U", "#EXTINF:8,", "#EXT-X-BYTERANGE:500@0", "a.aac", "#EXT-X-ENDLIST"].join("\n"))
        await offlineDownload(environment(), direct({ url: master, type: "m3u8", quality: "480p" }))
        await reaches("7-3-sub", "downloading")
        await vi.waitFor(async () => expect((await itemOf("7-3-sub"))?.size).toBe(3500))
        // it stays while the download moves on
        t.send({ type: "progress", id: "7-3-sub", bytes: 2000, total: null, fraction: 0.33 })
        expect(await itemOf("7-3-sub")).toMatchObject({ progress: 0.33, bytes: 2000, size: 3500 })
    })

    it("loads the small stream for 480p when the playlist names no heights, and an address without an ending by what it answers", async () => {
        const address = "https://cdn.example/watch/abc"
        kinds.set(address, "application/vnd.apple.mpegurl; charset=utf-8")
        pages.set(address, ["#EXTM3U", "#EXT-X-STREAM-INF:BANDWIDTH=5000000", "/big.m3u8", "#EXT-X-STREAM-INF:BANDWIDTH=1400000", "/small.m3u8"].join("\n"))
        for (const name of ["big", "small"]) pages.set(`https://cdn.example/${name}.m3u8`, ["#EXTM3U", "#EXTINF:4,", `${name}.ts`, "#EXT-X-ENDLIST"].join("\n"))
        await offlineDownload(environment(), direct({ url: address, type: "mp4", quality: "480p" }))
        await reaches("7-3-sub", "downloading")
        expect(t.requests[0]!.parts!.map(part => part.url)).toEqual(["https://cdn.example/small.ts"])
        expect(await itemOf("7-3-sub")).toMatchObject({ quality: "480p", files: { video: "video.ts" } })
    })
})

describe("failures", () => {
    it("of finding the files: protected stream, refused playlist, no source, no connection", async () => {
        pages.set("https://cdn.example/drm.m3u8", ["#EXTM3U", `#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://k"`, "#EXTINF:4,", "0.ts", "#EXT-X-ENDLIST"].join("\n"))
        pages.set("https://cdn.example/gone.m3u8", 403)
        await offlineDownload(environment(), direct({ url: "https://cdn.example/drm.m3u8", type: "m3u8", episode: "1" }))
        await offlineDownload(environment(), direct({ url: "https://cdn.example/gone.m3u8", type: "m3u8", episode: "2" }))
        await reaches("7-1-sub", "failed")
        await reaches("7-2-sub", "failed")
        expect(await itemOf("7-1-sub")).toMatchObject({ failure: "SOURCE_UNAVAILABLE", ready: false })
        expect(await itemOf("7-2-sub")).toMatchObject({ failure: "SOURCE_REFUSED" })
        await offlineBatch(environment(), batch([99]))
        await reaches("105333-99-sub", "failed")
        expect(await itemOf("105333-99-sub")).toMatchObject({ failure: "SOURCE_UNAVAILABLE", error: "prov: episode 99 not found" })
        // no answer of the playlist's host: tried again later
        await offlineDownload(environment(), direct({ url: "https://cdn.example/unreachable.m3u8", type: "m3u8", episode: "4" }))
        await vi.waitFor(async () => expect((await database!.then(db => db.select().from(offlineItems))).find(row => row.id === "7-4-sub")).toMatchObject({ status: "queued", tries: 1, retryAt: now + RETRY_PAUSES_MS[0]! }))
        expect(t.requests).toHaveLength(0)
    })

    it("of the connection are tried again with growing pauses, then the episode has failed", async () => {
        await offlineDownload(environment(), direct())
        await reaches("7-3-sub", "downloading")
        for (const pause of RETRY_PAUSES_MS) {
            const before = t.requests.length
            t.send(failedEvent("7-3-sub", "CONNECTION"))
            await reaches("7-3-sub", "queued")
            now += pause - 1
            await lookAgain()
            await new Promise(resolve => setTimeout(resolve, 20))
            expect(t.requests, "not before the pause is over").toHaveLength(before)
            now += 2
            await lookAgain()
            await reaches("7-3-sub", "downloading")
            expect(t.requests).toHaveLength(before + 1)
        }
        t.send(failedEvent("7-3-sub", "CONNECTION"))
        await reaches("7-3-sub", "failed")
        expect(await itemOf("7-3-sub")).toMatchObject({ failure: "CONNECTION", error: "CONNECTION happened" })
        expect(t.requests).toHaveLength(1 + RETRY_PAUSES_MS.length)
        // the user's retry starts the count anew
        await offlineAction(environment(), { id: "7-3-sub", action: "retry" })
        await reaches("7-3-sub", "downloading")
        expect((await itemOf("7-3-sub"))?.failure).toBeUndefined()
    })

    it("are classed as the screens know them: full storage, refusal, the unknown", async () => {
        await offlineDownload(environment(), direct({ episode: "1" }))
        await reaches("7-1-sub", "downloading")
        t.send(failedEvent("7-1-sub", "STORAGE_FULL"))
        await reaches("7-1-sub", "failed")
        expect((await itemOf("7-1-sub"))?.failure).toBe("STORAGE_FULL")

        // the player's own address was refused for good: no new try
        await offlineDownload(environment(), direct({ episode: "2" }))
        await reaches("7-2-sub", "downloading")
        t.send(failedEvent("7-2-sub", "SOURCE_REFUSED", 403))
        await reaches("7-2-sub", "failed")
        expect((await itemOf("7-2-sub"))?.failure).toBe("SOURCE_REFUSED")

        // a refusal that describes the moment: tried again
        await offlineDownload(environment(), direct({ episode: "5" }))
        await reaches("7-5-sub", "downloading")
        t.send(failedEvent("7-5-sub", "SOURCE_REFUSED", 503))
        await reaches("7-5-sub", "queued")
        await offlineAction(environment(), { id: "7-5-sub", action: "remove" })

        await offlineDownload(environment(), direct({ episode: "6" }))
        await reaches("7-6-sub", "downloading")
        t.send(failedEvent("7-6-sub", "UNKNOWN"))
        await reaches("7-6-sub", "failed")
        expect((await itemOf("7-6-sub"))?.failure).toBe("UNKNOWN")
    })

    it("a stop by the system waits and goes on by itself, and pauses once it was stopped again after every pause", async () => {
        await offlineDownload(environment(), direct({ episode: "7" }))
        for (const pause of RETRY_PAUSES_MS) {
            await reaches("7-7-sub", "downloading")
            const before = t.requests.length
            t.send(failedEvent("7-7-sub", "CANCELLED"))
            await reaches("7-7-sub", "queued")
            // not at once: the pause of the other tries
            now += pause - 1
            await lookAgain()
            expect(await statusOf("7-7-sub")).toBe("queued")
            expect(t.requests).toHaveLength(before)
            now += 2
            await lookAgain()
        }
        await reaches("7-7-sub", "downloading")
        const before = t.requests.length
        t.send(failedEvent("7-7-sub", "CANCELLED"))
        await reaches("7-7-sub", "paused")
        now += 10 * 60_000
        await lookAgain()
        expect(t.requests).toHaveLength(before)
        // the user's own tap starts it afresh
        await offlineAction(environment(), { id: "7-7-sub", action: "resume" })
        await reaches("7-7-sub", "downloading")
    })

    /** A run that brings new data for more than a minute */
    const loadsOn = async (id: string) => {
        t.send({ type: "progress", id, bytes: 1_000, total: null, fraction: 0.1 })
        now += 61_000
        t.send({ type: "progress", id, bytes: 900_000, total: null, fraction: 0.2 })
        await vi.waitFor(async () => expect((await database!.then(db => db.select().from(offlineItems))).find(row => row.id === id)?.tries).toBe(0))
    }

    it("start to count anew once a run brought data for a while: a long download is not paused or failed by its fifth stop", async () => {
        await offlineDownload(environment(), direct({ episode: "8" }))
        for (const kind of ["CANCELLED", "CONNECTION", "CANCELLED", "CANCELLED", "CONNECTION", "CANCELLED"] as const) {
            await reaches("7-8-sub", "downloading")
            await loadsOn("7-8-sub")
            t.send(failedEvent("7-8-sub", kind))
            await reaches("7-8-sub", "queued")
            now += RETRY_PAUSES_MS[0]! + 1
            await lookAgain()
        }
        await reaches("7-8-sub", "downloading")
        expect(t.removed).toEqual([])
    })

    it("ask for a new address each time a link ran out after a while, and keep what is there", async () => {
        await offlineBatch(environment(), batch([1]))
        for (let i = 0; i < 3; i++) {
            await reaches("105333-1-sub", "downloading")
            await loadsOn("105333-1-sub")
            t.send(failedEvent("105333-1-sub", "SOURCE_REFUSED", i % 2 ? 410 : 403))
            await reaches("105333-1-sub", "queued")
            now += RETRY_PAUSES_MS[0]! + 1
            await lookAgain()
        }
        await reaches("105333-1-sub", "downloading")
        expect(asked.map(request => request.refresh)).toEqual([false, true, true, true])
        expect(t.removed).toEqual([])
    })

    it("ask for a new address when the source answers with a web page instead of the video, and never call that ready", async () => {
        const video = "https://cdn.example/1080p.mp4"
        answer = async () => ({ videoSources: [{ url: video, quality: "1080p", type: "mp4" }], subtitles: [] })
        pages.set(video, "<html>gone</html>")
        kinds.set(video, "text/html; charset=utf-8")
        await offlineBatch(environment(), batch([1]))
        await reaches("105333-1-sub", "queued")
        expect(t.requests).toEqual([])
        kinds.set(video, "video/mp4")
        now += RETRY_PAUSES_MS[0]! + 1
        await lookAgain()
        await reaches("105333-1-sub", "downloading")
        expect(asked.at(-1)?.refresh).toBe(true)
    })

    it("hear a message of the loader that comes before the queue noted the start", async () => {
        const { enqueue } = t.device.loader
        t.device.loader.enqueue = async request => {
            await enqueue(request)
            t.send({ type: "done", id: request.id, bytes: 5_000, resumedFrom: 0 })
        }
        await offlineDownload(environment(), direct({ episode: "9" }))
        await reaches("7-9-sub", "ready")
    })

    it("never come from a subtitle: each is asked with the source's headers, may be passed over, and only the ones that came are listed", async () => {
        const subtitle = (name: string) => ({ url: `https://cdn.example/${name}.vtt`, language: name, isDefault: false })
        const folder = `${ROOT}/episodes/7-10-sub`
        pages.set("https://cdn.example/direct.mp4", "")
        t.device.has = async address => address === `${folder}/subtitle-1.vtt`
        await offlineDownload(environment(), direct({ episode: "10", subtitles: [subtitle("dead"), subtitle("good")] }))
        await reaches("7-10-sub", "downloading")
        const headers = { Referer: "https://stream.example/" }
        expect(t.requests[0]!.parts).toEqual([
            { url: "https://cdn.example/dead.vtt", path: `${folder}/subtitle-0.vtt`, weight: 0, extra: true, headers },
            { url: "https://cdn.example/good.vtt", path: `${folder}/subtitle-1.vtt`, weight: 0, extra: true, headers },
            { url: "https://cdn.example/direct.mp4", path: `${folder}/video.mp4` },
        ])
        t.send({ type: "done", id: "7-10-sub", bytes: 5_000, resumedFrom: 0 })
        await reaches("7-10-sub", "ready")
        expect((await itemOf("7-10-sub"))?.files).toMatchObject({ video: "video.mp4", subtitles: [{ file: "subtitle-1.vtt", language: "good" }] })
    })

    it("of an address the provider gave get one new try with a freshly asked source", async () => {
        answer = async () => ({ videoSources: [{ server: "First", url: "https://cdn.example/1.mp4", quality: "auto", type: "mp4" }] })
        await offlineBatch(environment(), batch([1]))
        await reaches("105333-1-sub", "downloading")
        t.send(failedEvent("105333-1-sub", "SOURCE_REFUSED", 403))
        await reaches("105333-1-sub", "queued")
        now += RETRY_PAUSES_MS[0]! + 1
        await lookAgain()
        await reaches("105333-1-sub", "downloading")
        expect(asked).toEqual([{ episodeNumber: 1, refresh: false }, { episodeNumber: 1, refresh: true }])
        t.send(failedEvent("105333-1-sub", "SOURCE_REFUSED", 403))
        await reaches("105333-1-sub", "failed")
        // a failed episode may be queued again
        expect(await offlineBatch(environment(), batch([1]))).toBe(1)
        await reaches("105333-1-sub", "downloading")
    })
})

describe("a source that refuses again with a fresh address", () => {
    const german = (name: string) => ({ server: "German", audioLanguages: ["de"], headers: {}, url: `https://${name}.example/1.mp4`, quality: "1080p", type: "mp4" })
    const loaded = () => t.requests.at(-1)?.parts?.[0]?.url

    it("gives its place to the next one in the same language; the last one's refusal ends it, and a retry begins with the first", async () => {
        answer = async () => ({ videoSources: [{ ...german("english"), server: "English", audioLanguages: ["en"] }, german("best"), german("spare")] })
        await offlineBatch(environment(), batch([1], { server: "German", quality: "1080p" }))
        for (const [index, address] of ["best", "best", "spare"].entries()) {
            await reaches("105333-1-sub", "downloading")
            expect(loaded()).toBe(`https://${address}.example/1.mp4`)
            t.send(failedEvent("105333-1-sub", "SOURCE_REFUSED", 403))
            await reaches("105333-1-sub", index < 2 ? "queued" : "failed")
            now += RETRY_PAUSES_MS[index]! + 1
            await lookAgain()
        }
        await offlineAction(environment(), { action: "retry", id: "105333-1-sub" })
        await reaches("105333-1-sub", "downloading")
        expect(loaded()).toBe("https://best.example/1.mp4")
    })

    it("one that asks for a long wait rests: this episode and the next one take the other source at once", async () => {
        answer = async () => ({ videoSources: [german("best"), german("spare")] })
        await offlineBatch(environment(), batch([1], { server: "German", quality: "1080p" }))
        await reaches("105333-1-sub", "downloading")
        t.send({ ...failedEvent("105333-1-sub", "SOURCE_REFUSED", 429), retryAfterMs: 3_500_000 } as LoaderEvent)
        await vi.waitFor(() => expect(loaded()).toBe("https://spare.example/1.mp4"))
        await reaches("105333-1-sub", "downloading")
        // the other one rests too: now there is nothing left but to wait
        t.send({ ...failedEvent("105333-1-sub", "SOURCE_REFUSED", 429), retryAfterMs: 3_500_000 } as LoaderEvent)
        await reaches("105333-1-sub", "queued")
        expect((await itemOf("105333-1-sub"))?.retryAt).toBe(now + LONGEST_WAIT_MS)
        now += 3_500_001
        await offlineBatch(environment(), batch([2], { server: "German", quality: "1080p" }))
        await reaches("105333-2-sub", "downloading")
        expect(loaded()).toBe("https://best.example/1.mp4")
    })

    it("a broken connection gets one try more before that", async () => {
        answer = async () => ({ videoSources: [german("best"), german("spare")] })
        await offlineBatch(environment(), batch([1], { server: "German", quality: "1080p" }))
        const addresses: (string | undefined)[] = []
        for (const pause of RETRY_PAUSES_MS) {
            await reaches("105333-1-sub", "downloading")
            addresses.push(loaded())
            t.send(failedEvent("105333-1-sub", "CONNECTION"))
            await reaches("105333-1-sub", "queued")
            now += pause + 1
            await lookAgain()
        }
        await reaches("105333-1-sub", "downloading")
        expect([...addresses, loaded()].map(address => address?.slice(8, 12))).toEqual(["best", "best", "best", "spar"])
    })
})

describe("a plain file", () => {
    const load = async (size: string | null) => {
        pages.set("https://cdn.example/1.mp4", "")
        if (size) pieces.set("https://cdn.example/1.mp4", size)
        await offlineBatch(environment(), batch([1]))
        await reaches("105333-1-sub", "downloading")
        return t.requests.at(-1)!.parts!.filter(part => part.path?.endsWith("video.mp4"))
    }
    const MB = 1024 ** 2

    it("comes in pieces that make up the whole when its source gives pieces", async () => {
        const parts = await load(`bytes 0-0/${10 * MB + 5}`)
        expect(parts.map(part => part.range)).toEqual([{ from: 0, length: 4 * MB }, { from: 4 * MB, length: 4 * MB }, { from: 8 * MB, length: 2 * MB + 5 }])
    })

    it("comes whole when its source gives only that, does not say how long it is, or it is small", async () => {
        expect(await load(null)).toEqual([expect.not.objectContaining({ range: expect.anything() })])
    })

    it("comes whole when it is small", async () => {
        expect(await load(`bytes 0-0/${5 * MB}`)).toHaveLength(1)
    })
})

describe("a source that does not answer for a moment", () => {
    const working = (episodeNumber: number) => ({ videoSources: [{ server: "First", url: `https://cdn.example/${episodeNumber}.mp4`, quality: "auto", type: "mp4" }] })

    it("is asked again after a pause: a 5xx, a time-out, an extension that failed; then the episode loads", async () => {
        const errors = [new CoreError("prov: the site answered 503", 503), new CoreError("prov: findEpisodeServer took too long", 500), new CoreError("the source gave no answer in time", 504)]
        answer = async episodeNumber => {
            const error = errors.shift()
            if (error) throw error
            return working(episodeNumber)
        }
        await offlineBatch(environment(), batch([1]))
        for (const [index, pause] of RETRY_PAUSES_MS.entries()) {
            await vi.waitFor(async () => expect((await database!.then(db => db.select().from(offlineItems)))[0]).toMatchObject({ status: "queued", tries: index + 1, retryAt: now + pause }))
            now += pause + 1
            await lookAgain()
        }
        await reaches("105333-1-sub", "downloading")
        expect(asked).toHaveLength(1 + RETRY_PAUSES_MS.length)
    })

    it("fails after the last pause, with what the source said", async () => {
        answer = async () => { throw new CoreError("prov: the site answered 502", 502) }
        await offlineBatch(environment(), batch([1]))
        for (const [index, pause] of RETRY_PAUSES_MS.entries()) {
            await vi.waitFor(() => expect(asked).toHaveLength(index + 1))
            await reaches("105333-1-sub", "queued")
            now += pause + 1
            await lookAgain()
        }
        await reaches("105333-1-sub", "failed")
        expect(await itemOf("105333-1-sub")).toMatchObject({ failure: "SOURCE_UNAVAILABLE", error: "prov: the site answered 502" })
        expect(asked).toHaveLength(1 + RETRY_PAUSES_MS.length)
    })

    it("is not asked again when the answer is final: not there, a human check, an extension that says 404", async () => {
        const errors: Record<number, CoreError> = {
            1: new CoreError("prov: no video sources found for episode 1", 404),
            2: new CoreError("prov: the site asks for a human check (Cloudflare) that the app cannot pass by itself.", 503),
            3: new CoreError("prov: findEpisodeServer failed: HTTP 404", 500),
            4: new CoreError("prov: findEpisodeServer failed: no server found", 500),
        }
        answer = async episodeNumber => { throw errors[episodeNumber]! }
        await offlineBatch(environment(), batch([1, 2, 3, 4]))
        for (const episode of [1, 2, 3, 4]) await reaches(`105333-${episode}-sub`, "failed")
        expect(asked).toHaveLength(4)
    })
})

describe("the parts of an earlier run", () => {
    const id = "105333-1-sub"
    const offers = (...sources: Record<string, unknown>[]) => { answer = async () => ({ videoSources: sources.map(source => ({ type: "mp4", ...source })) }) }
    const breakOff = async () => {
        t.send(failedEvent(id, "CONNECTION"))
        await reaches(id, "queued")
        t.calls.length = 0
        t.removed.length = 0
        now += RETRY_PAUSES_MS.at(-1)! + 1
        await lookAgain()
        await reaches(id, "downloading")
    }

    it("are kept when the same source comes with a new address", async () => {
        offers({ server: "First", quality: "1080p", url: "https://cdn1.example/a.mp4?token=1" })
        await offlineBatch(environment(), batch([1]))
        await reaches(id, "downloading")
        offers({ server: "First", quality: "1080p", url: "https://cdn2.example/f/9x8y/a.mp4?token=2" })
        await breakOff()
        expect(t.calls).toEqual([`enqueue ${id}`])
        expect(t.removed).toEqual([])
        expect(t.requests.at(-1)).toMatchObject({ continueParts: true, url: "https://cdn2.example/f/9x8y/a.mp4?token=2" })
        // also over a restart of the app
        await forgetOfflineService()
        t.statuses.set(id, { id, state: "interrupted", bytes: 4000, total: null, validator: null, failure: null })
        t.calls.length = 0
        await offlineSnapshot(environment())
        await vi.waitFor(() => expect(t.calls).toEqual([`enqueue ${id}`]))
    })

    it("are thrown away when another server or quality steps in with as many parts", async () => {
        offers({ server: "First", quality: "1080p", url: "https://cdn.example/a.mp4" })
        await offlineBatch(environment(), batch([1]))
        await reaches(id, "downloading")
        offers({ server: "Second", quality: "1080p", url: "https://cdn.example/a.mp4" })
        t.send({ type: "progress", id, bytes: 4096, total: null, fraction: 0.25 })
        await breakOff()
        expect(t.calls).toEqual([`forget ${id}`, `enqueue ${id}`])
        expect(t.removed).toEqual([`${ROOT}/episodes/${id}`])
        expect(await itemOf(id)).toMatchObject({ progress: 0, bytes: 0 })
        offers({ server: "Second", quality: "720p", url: "https://cdn.example/a.mp4" })
        await breakOff()
        expect(t.calls).toEqual([`forget ${id}`, `enqueue ${id}`])
    })

    it("are thrown away when an HLS source gives another stream of the same length", async () => {
        const master = "https://cdn.example/ep/master.m3u8"
        const stream = (height: number, bandwidth: number) => [`#EXT-X-STREAM-INF:BANDWIDTH=${bandwidth},RESOLUTION=100x${height}`, `${height}/index.m3u8`]
        const media = ["#EXTM3U", "#EXTINF:4,", "0.ts", "#EXTINF:4,", "1.ts", "#EXT-X-ENDLIST"].join("\n")
        for (const height of [720, 1080]) pages.set(`https://cdn.example/ep/${height}/index.m3u8`, media)
        pages.set(master, ["#EXTM3U", ...stream(1080, 5_000_000), ...stream(720, 2_000_000)].join("\n"))
        offers({ server: "First", quality: "auto", url: master, type: "m3u8" })
        await offlineBatch(environment(), batch([1]))
        await reaches(id, "downloading")
        pages.set(master, ["#EXTM3U", ...stream(720, 2_000_000)].join("\n"))
        await breakOff()
        expect(t.calls).toEqual([`forget ${id}`, `enqueue ${id}`])
        await breakOff()
        expect(t.calls).toEqual([`enqueue ${id}`])
    })

    it("of a run before the marks (4.6.0) are thrown away once, nobody knows what they belong to", async () => {
        offers({ server: "First", quality: "1080p", url: "https://cdn.example/a.mp4" })
        await offlineBatch(environment(), batch([1]))
        await reaches(id, "downloading")
        expect(t.calls, "nothing to throw away before the first run").toEqual([`enqueue ${id}`])
        await forgetOfflineService()
        const db = await database!
        await db.update(offlineItems).set({ source: { wanted: "Auto" } })
        t.statuses.set(id, { id, state: "interrupted", bytes: 4000, total: null, validator: null, failure: null })
        t.calls.length = 0
        await offlineSnapshot(environment())
        await reaches(id, "downloading")
        expect(t.calls).toEqual([`forget ${id}`, `enqueue ${id}`])
        await breakOff()
        expect(t.calls).toEqual([`enqueue ${id}`])
    })

    it("of a failed episode queued anew go with another quality and stay with the same one", async () => {
        offers({ server: "First", quality: "1080p", url: "https://cdn.example/a.mp4" }, { server: "First", quality: "720p", url: "https://cdn.example/b.mp4" })
        const again = async (quality: string) => {
            t.send(failedEvent(id, "STORAGE_FULL"))
            await reaches(id, "failed")
            t.calls.length = 0
            await offlineBatch(environment(), batch([1], { quality }))
            await reaches(id, "downloading")
        }
        await offlineBatch(environment(), batch([1], { quality: "1080p" }))
        await reaches(id, "downloading")
        await again("1080p")
        expect(t.calls).toEqual([`enqueue ${id}`])
        await again("720p")
        expect(t.calls).toEqual([`forget ${id}`, `enqueue ${id}`])
    })
})

describe("the user's actions", () => {
    it("pause, resume and remove an episode; an unknown id is an error", async () => {
        await offlineBatch(environment(), batch([1, 2, 3]))
        await reaches("105333-2-sub", "downloading")
        expect(await offlineAction(environment(), { id: "105333-1-sub", action: "pause" })).toBe(true)
        expect(await statusOf("105333-1-sub")).toBe("paused")
        expect(t.calls).toContain("cancel 105333-1-sub")
        // its place goes to the next one
        await reaches("105333-3-sub", "downloading")
        await offlineAction(environment(), { id: "105333-1-sub", action: "resume" })
        expect(await statusOf("105333-1-sub")).toBe("queued")
        // an event of the run that was cancelled does not wake it
        t.send({ type: "done", id: "105333-1-sub", bytes: 5, resumedFrom: 0 })
        expect(await statusOf("105333-1-sub")).toBe("queued")

        await offlineAction(environment(), { id: "105333-2-sub", action: "remove" })
        expect(await itemOf("105333-2-sub")).toBeUndefined()
        expect(t.calls).toContain("forget 105333-2-sub")
        // the episode's folder and the picture that was to be saved with it
        expect(t.removed).toEqual([`${ROOT}/episodes/105333-2-sub`, `${ROOT}/artwork/105333-2-sub-cover.jpg`])
        expect((await database!.then(db => db.select().from(offlineItems))).map(row => row.id).sort()).toEqual(["105333-1-sub", "105333-3-sub"])
        await reaches("105333-1-sub", "downloading")

        await expect(offlineAction(environment(), { id: "nothing", action: "pause" })).rejects.toMatchObject({ message: "invalid id", status: 500 })
        await expect(offlineAction(environment(), { id: "105333-1-sub", action: "explode" })).rejects.toMatchObject({ status: 400 })
        await expect(offlinePosition(environment(), { id: "nothing", positionMs: 1 })).rejects.toThrow("invalid id")
    })

    it("resume while the paused start still hands over its request: the new run is not cancelled", async () => {
        const enqueue = t.device.loader.enqueue
        let handedOver = () => {}
        t.device.loader.enqueue = async request => {
            await enqueue(request)
            if (t.requests.length === 1) await new Promise<void>(resolve => handedOver = resolve)
        }
        await offlineBatch(environment(), batch([1]))
        await vi.waitFor(() => expect(t.requests).toHaveLength(1))
        await offlineAction(environment(), { id: "105333-1-sub", action: "pause" })
        await offlineAction(environment(), { id: "105333-1-sub", action: "resume" })
        await reaches("105333-1-sub", "downloading")
        handedOver()
        await new Promise(resolve => setTimeout(resolve, 20))
        expect(t.calls).toEqual(["enqueue 105333-1-sub", "cancel 105333-1-sub", "enqueue 105333-1-sub"])
        expect(await statusOf("105333-1-sub")).toBe("downloading")
    })

    it("resume while the paused start still asks the provider: its late failure does not count for the new one", async () => {
        const waiting: { resolve: (value: unknown) => void, reject: (error: Error) => void }[] = []
        answer = () => new Promise((resolve, reject) => void waiting.push({ resolve, reject }))
        await offlineBatch(environment(), batch([1]))
        await vi.waitFor(() => expect(waiting).toHaveLength(1))
        await offlineAction(environment(), { id: "105333-1-sub", action: "pause" })
        await offlineAction(environment(), { id: "105333-1-sub", action: "resume" })
        await vi.waitFor(() => expect(waiting).toHaveLength(2))
        waiting[0]!.reject(new CoreError("too late", 500))
        await new Promise(resolve => setTimeout(resolve, 20))
        expect(await statusOf("105333-1-sub")).toBe("resolving")
        waiting[1]!.resolve({ videoSources: [{ server: "First", url: "https://cdn.example/1.mp4", quality: "auto", type: "mp4" }] })
        await reaches("105333-1-sub", "downloading")
        expect(t.requests).toHaveLength(1)
    })

    it("resume gives the episode all its tries again", async () => {
        await offlineDownload(environment(), direct({ episode: "8" }))
        for (const pause of RETRY_PAUSES_MS) {
            await reaches("7-8-sub", "downloading")
            t.send(failedEvent("7-8-sub", "CONNECTION"))
            await reaches("7-8-sub", "queued")
            now += pause + 1
            await lookAgain()
        }
        await reaches("7-8-sub", "downloading")
        await offlineAction(environment(), { id: "7-8-sub", action: "pause" })
        await offlineAction(environment(), { id: "7-8-sub", action: "resume" })
        await reaches("7-8-sub", "downloading")
        t.send(failedEvent("7-8-sub", "CONNECTION"))
        await reaches("7-8-sub", "queued")
    })

    it("keeps where the user stopped watching", async () => {
        await offlineDownload(environment(), direct())
        expect(await offlinePosition(environment(), { id: "7-3-sub", positionMs: 61_234.4 })).toBe(true)
        expect((await itemOf("7-3-sub"))?.position).toBe(61_234)
        await forgetOfflineService()
        expect((await itemOf("7-3-sub"))?.position).toBe(61_234)
    })
})

describe("watched episodes (Delete watched episodes, incognito mode)", () => {
    const settle = async (episodes: number[]) => {
        await offlineBatch(environment(), batch(episodes))
        for (const number of episodes) {
            await reaches(`105333-${number}-sub`, "downloading")
            t.send({ type: "done", id: `105333-${number}-sub`, bytes: 5, resumedFrom: 0 })
            await reaches(`105333-${number}-sub`, "ready")
        }
    }
    const start = async (switches: Record<string, unknown>) => {
        await firstStart({ library: {} }, environment().core)
        await patchAppSwitches({ body: switches, query: undefined, path: {} } as never, environment().core)
    }
    const watched = (number: number) => offlinePosition(environment(), { id: `105333-${number}-sub`, positionMs: 0, watched: true })

    it("off (the default): a watched episode stays and is noted as watched", async () => {
        await start({})
        await settle([1])
        await watched(1)
        expect((await itemOf("105333-1-sub"))?.watchedAt).toBe(now)
        expect(t.removed).toEqual([])
    })

    it("a watched episode is handed on for the list's progress, once and also when it is deleted; a failure there changes nothing", async () => {
        await start({ deleteWatchedEpisodes: "watched" })
        await settle([1])
        const handed: unknown[] = []
        const withLists = {
            ...environment(),
            watched: async (episode: unknown) => {
                handed.push(episode)
                throw new Error("no lists")
            },
        }
        await forgetOfflineService()
        await offlinePosition(withLists, { id: "105333-1-sub", positionMs: 61_000 })
        expect(handed).toEqual([])
        expect(await offlinePosition(withLists, { id: "105333-1-sub", positionMs: 0, watched: true })).toBe(true)
        expect(handed).toEqual([{ mediaId: 105333, episodeNumber: 1, totalEpisodes: 0 }])
        expect(await itemOf("105333-1-sub")).toBeUndefined()
    })

    it("keeps when a position was saved, so the newer one of the download and the stream can be told", async () => {
        await start({})
        await settle([1])
        expect((await itemOf("105333-1-sub"))?.positionAt).toBeUndefined()
        await offlinePosition(environment(), { id: "105333-1-sub", positionMs: 81_000 })
        expect(await itemOf("105333-1-sub")).toMatchObject({ position: 81_000, positionAt: now })
    })

    it("\"watched\": the watched episode goes, the others stay", async () => {
        await start({ deleteWatchedEpisodes: "watched" })
        await settle([1, 2])
        await offlinePosition(environment(), { id: "105333-1-sub", positionMs: 900_000 })
        expect(await itemOf("105333-1-sub")).toBeDefined()
        await watched(1)
        expect(await itemOf("105333-1-sub")).toBeUndefined()
        expect(await itemOf("105333-2-sub")).toBeDefined()
        expect(t.removed).toContain(`${ROOT}/episodes/105333-1-sub`)
    })

    it("80 % while it plays: watched and handed on at once, deleted only when it stops, and then not handed on again", async () => {
        await start({ deleteWatchedEpisodes: "watched" })
        await settle([1])
        const handed: unknown[] = []
        const withLists = { ...environment(), watched: async (episode: unknown) => { handed.push(episode) } }
        await forgetOfflineService()
        await offlinePosition(withLists, { id: "105333-1-sub", positionMs: 1_150_000, watched: true, playing: true })
        expect(handed).toHaveLength(1)
        expect(await itemOf("105333-1-sub")).toMatchObject({ watchedAt: now, position: 1_150_000 })
        expect(t.removed).toEqual([])
        await offlinePosition(withLists, { id: "105333-1-sub", positionMs: 0, watched: true })
        expect(handed).toHaveLength(1)
        expect(await itemOf("105333-1-sub")).toBeUndefined()
    })

    it("80 % while it plays, then the app ends before the player stops: the next start deletes it, without handing it on again", async () => {
        await start({ deleteWatchedEpisodes: "watched" })
        await settle([1])
        const handed: unknown[] = []
        const withLists = { ...environment(), watched: async (episode: unknown) => { handed.push(episode) } }
        await offlinePosition(withLists, { id: "105333-1-sub", positionMs: 1_150_000, watched: true, playing: true })
        await forgetOfflineService()
        expect(await itemOf("105333-1-sub")).toBeUndefined()
        expect(t.removed).toContain(`${ROOT}/episodes/105333-1-sub`)
        expect(handed).toHaveLength(1)
    })

    it("\"keep-one\": the watched one stays, the watched ones before it go", async () => {
        await start({ deleteWatchedEpisodes: "keep-one" })
        await settle([1, 2, 3])
        await watched(1)
        expect(await itemOf("105333-1-sub")).toBeDefined()
        await watched(3)
        // episode 2 was never watched: it stays
        expect((await offlineSnapshot(environment())).items.map(item => item.id).sort()).toEqual(["105333-2-sub", "105333-3-sub"])
    })

    it("incognito: no position kept, nothing noted, nothing deleted", async () => {
        await start({ deleteWatchedEpisodes: "watched", incognitoMode: true })
        await settle([1])
        expect(await offlinePosition(environment(), { id: "105333-1-sub", positionMs: 61_000 })).toBe(true)
        await watched(1)
        const item = await itemOf("105333-1-sub")
        expect(item?.position).toBe(0)
        expect(item?.positionAt).toBeUndefined()
        expect(item?.watchedAt).toBeUndefined()
        expect(t.removed).toEqual([])
    })
})

describe("the network", () => {
    it("holds the queue on mobile data with Wi-Fi only, and without a connection", async () => {
        await offlineBatch(environment(), batch([1, 2, 3]))
        await reaches("105333-2-sub", "downloading")
        expect(await setOfflineSettings(environment(), { wifiOnly: true })).toBe(true)
        expect((await offlineSnapshot(environment())).waiting).toBe("")

        t.setNetwork(MOBILE)
        await reaches("105333-1-sub", "queued")
        await reaches("105333-2-sub", "queued")
        expect(await offlineSnapshot(environment())).toMatchObject({ wifiOnly: true, waiting: "wifi", network: MOBILE })
        expect(t.calls.filter(call => call.startsWith("cancel"))).toEqual(["cancel 105333-1-sub", "cancel 105333-2-sub"])
        const before = t.requests.length
        await lookAgain()
        expect(t.requests).toHaveLength(before)

        // the screens' own report says the same as the device
        await offlineNetwork(environment(), { connected: true, metered: false })
        await reaches("105333-1-sub", "downloading")
        expect((await offlineSnapshot(environment())).waiting).toBe("")
        expect(t.requests.at(-1)).toMatchObject({ continueParts: true })

        t.setNetwork({ known: true, connected: false, metered: false })
        await reaches("105333-1-sub", "queued")
        expect((await offlineSnapshot(environment())).waiting).toBe("internet")
        await setOfflineSettings(environment(), { wifiOnly: false })
        expect((await offlineSnapshot(environment())).waiting).toBe("internet")
        t.setNetwork(MOBILE)
        await reaches("105333-1-sub", "downloading")
    })

    it("keeps Wi-Fi only over a restart and waits while the network is not known; nothing waits without episodes", async () => {
        await setOfflineSettings(environment(), { wifiOnly: true })
        await forgetOfflineService()
        t.state.network = { known: false, connected: true, metered: false }
        expect(await offlineSnapshot(environment())).toMatchObject({ wifiOnly: true, waiting: "" })
        await offlineDownload(environment(), direct())
        expect(await offlineSnapshot(environment())).toMatchObject({ waiting: "wifi", network: { known: false } })
        expect(t.requests).toHaveLength(0)
        t.setNetwork(WIFI)
        await reaches("7-3-sub", "downloading")
    })
})

describe("after the app was ended", () => {
    const status = (id: string, state: LoaderStatus["state"], bytes: number): LoaderStatus => ({ id, state, bytes, total: null, validator: null, failure: null })

    it("goes on with what was interrupted, takes what finished and leaves what the system still holds", async () => {
        await offlineSettingsOff()
        await offlineBatch(environment(), batch([1, 2]))
        await reaches("105333-2-sub", "downloading")
        await offlineDownload(environment(), direct())
        expect(t.requests).toHaveLength(2)

        // a new start of the app: the core's memory is gone, the database and the loader's record are not
        await forgetOfflineService()
        t.statuses.set("105333-1-sub", status("105333-1-sub", "interrupted", 4000))
        t.statuses.set("105333-2-sub", status("105333-2-sub", "done", 9000))
        const snapshot = await offlineSnapshot(environment())
        expect(snapshot.items.find(item => item.id === "105333-2-sub")).toMatchObject({ status: "ready", ready: true, bytes: 9000, progress: 1 })
        await reaches("105333-1-sub", "downloading")
        await reaches("7-3-sub", "downloading")
        // the interrupted one is asked for again, keeping its finished parts; the source is asked anew
        expect(t.requests.slice(2).map(request => [request.id, request.continueParts])).toEqual([["105333-1-sub", true], ["7-3-sub", true]])
        expect(asked.filter(request => request.episodeNumber === 1)).toHaveLength(2)

        await forgetOfflineService()
        t.statuses.set("105333-1-sub", status("105333-1-sub", "running", 6000))
        t.statuses.set("7-3-sub", status("7-3-sub", "queued", 0))
        await offlineSnapshot(environment())
        await new Promise(resolve => setTimeout(resolve, 20))
        expect(t.requests, "held by the system: no new request").toHaveLength(4)
        t.send({ type: "done", id: "105333-1-sub", bytes: 9500, resumedFrom: 6000 })
        await reaches("105333-1-sub", "ready")
    })

    const offlineSettingsOff = () => setOfflineSettings(environment(), { wifiOnly: false })
})

describe("several things at once", () => {
    /** Every write of a download fails like a full storage, until the returned function is called */
    const fullStorage = async () => {
        const run = async (statement: string) => (await openDatabaseSync("core.db").prepareAsync(statement)).executeForRawResultAsync([])
        await run("CREATE TRIGGER full_storage BEFORE INSERT ON offline_items BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END")
        return () => run("DROP TRIGGER full_storage")
    }

    it("the same episode wanted twice at the same moment is one download, and every episode has its own place in the order", async () => {
        await setOfflineSettings(environment(), { wifiOnly: false })
        t.setNetwork({ known: true, connected: false, metered: false })
        const added = await Promise.all([offlineBatch(environment(), batch([1, 2])), offlineBatch(environment(), batch([1, 3]))])
        expect(added[0]! + added[1]!).toBe(3)
        const orders = (await offlineSnapshot(environment())).items.map(item => item.order)
        expect(new Set(orders).size).toBe(3)
    })

    it("an episode queued again while its removal still runs keeps its new files and its entry", async () => {
        await offlineBatch(environment(), batch([1]))
        await reaches("105333-1-sub", "downloading")
        let letGo = () => {}
        t.device.loader.forget = async id => {
            t.state.calls.push(`forget ${id}`)
            await new Promise<void>(resolve => { letGo = resolve })
        }
        const removal = offlineAction(environment(), { id: "105333-1-sub", action: "remove" })
        await vi.waitFor(() => expect(t.calls).toContain("forget 105333-1-sub"))
        const again = offlineBatch(environment(), batch([1]))
        await new Promise(resolve => setTimeout(resolve, 20))
        expect(t.requests, "not before the old files are gone").toHaveLength(1)
        t.device.loader.forget = async () => {}
        letGo()
        await removal
        expect(await again).toBe(1)
        await vi.waitFor(() => expect(t.requests).toHaveLength(2))
        expect((await database!.then(db => db.select().from(offlineItems))).map(row => row.id)).toEqual(["105333-1-sub"])
    })

    it("a removed episode stays gone after a restart when its folder cannot be deleted", async () => {
        await offlineBatch(environment(), batch([1]))
        await reaches("105333-1-sub", "downloading")
        t.device.removeFolder = async () => { throw new Error("the folder is in use") }
        expect(await offlineAction(environment(), { id: "105333-1-sub", action: "remove" })).toBe(true)
        await forgetOfflineService()
        expect(await itemOf("105333-1-sub")).toBeUndefined()
    })

    it("a full storage that also refuses the core's own notes does not hold up the queue", async () => {
        await offlineBatch(environment(), batch([1, 2, 3]))
        await reaches("105333-2-sub", "downloading")
        events.length = 0
        const free = await fullStorage()
        t.send(failedEvent("105333-1-sub", "STORAGE_FULL"))
        await reaches("105333-1-sub", "failed")
        expect(await itemOf("105333-1-sub")).toMatchObject({ failure: "STORAGE_FULL" })
        // the next one is not burnt on a storage that is known to be full, and the one on its way goes on
        await settled()
        expect(await statusOf("105333-3-sub")).toBe("queued")
        expect(await statusOf("105333-2-sub")).toBe("downloading")
        expect(events.some(event => event.type === OFFLINE_EVENT), "the screens hear of it").toBe(true)
        await free()
        await offlineAction(environment(), { id: "105333-1-sub", action: "retry" })
        await reaches("105333-1-sub", "downloading")
    })

    it("a playlist the phone's own fetch could not load counts as no connection and is asked for again", async () => {
        // expo/fetch, the app's fetch on the device, throws its own error for a lost network and for a time-out
        const hls = { ...environment(), core: { ...environment().core, fetch: async () => { throw new Error("fetch failed: The operation was aborted.") } } }
        await offlineDownload(hls, direct({ url: "https://cdn.example/list.m3u8", type: "hls" }))
        await vi.waitFor(async () => expect(["queued", "failed"]).toContain((await offlineSnapshot(hls)).items[0]?.status))
        await new Promise(resolve => setTimeout(resolve, 20))
        expect((await offlineSnapshot(hls)).items[0]?.status).toBe("queued")
    })

    it("what the system still holds stops when the app starts on mobile data with Wi-Fi only", async () => {
        await setOfflineSettings(environment(), { wifiOnly: true })
        await offlineBatch(environment(), batch([1]))
        await reaches("105333-1-sub", "downloading")
        await forgetOfflineService()
        t.statuses.set("105333-1-sub", { ...failedEvent("105333-1-sub", "UNKNOWN"), state: "running", bytes: 10, total: 100 } as unknown as LoaderStatus)
        t.setNetwork({ known: true, connected: true, metered: true })
        expect(await statusOf("105333-1-sub")).toBe("queued")
        expect(t.calls).toContain("cancel 105333-1-sub")
    })
})

describe("the quality", () => {
    const sources = (...qualities: string[]) => async () => ({ videoSources: qualities.map(quality =>
        ({ server: "First", url: `https://cdn.example/${encodeURIComponent(quality)}.mp4`, quality, type: "mp4" })) })
    const wish = async (quality: string) => {
        await offlineBatch(environment(), batch([1], { quality }))
        await reaches("105333-1-sub", "downloading")
        return { url: decodeURIComponent(t.requests.at(-1)!.url), quality: (await itemOf("105333-1-sub"))?.quality }
    }

    it("a source with the wanted height is taken whatever its label says around it", async () => {
        answer = sources("1080p", "auto", "Sub - 480p")
        expect(await wish("480p")).toEqual({ url: "https://cdn.example/Sub - 480p.mp4", quality: "480p" })
    })

    it("the saved episode names what was loaded, not what was wanted", async () => {
        answer = sources("1080p")
        expect(await wish("480p")).toEqual({ url: "https://cdn.example/1080p.mp4", quality: "1080p" })
    })

    it("without the wanted height the next lower one is taken, else the lowest", async () => {
        answer = sources("1080p", "360p", "720p")
        expect(await wish("480p")).toEqual({ url: "https://cdn.example/360p.mp4", quality: "360p" })
        await offlineAction(environment(), { id: "105333-1-sub", action: "remove" })
        answer = sources("1080p", "720p")
        expect(await wish("480p")).toEqual({ url: "https://cdn.example/720p.mp4", quality: "720p" })
    })

    it("a source that does not say its height is saved as Auto", async () => {
        answer = sources("auto")
        expect(await wish("480p")).toEqual({ url: "https://cdn.example/auto.mp4", quality: "Auto" })
    })

    it("of an HLS source is the height of the stream taken; a later try still knows the wish", async () => {
        const master = "https://cdn.example/ep/master.m3u8"
        const media = ["#EXTM3U", "#EXTINF:4,", "0.ts", "#EXT-X-ENDLIST"].join("\n")
        pages.set(master, ["#EXTM3U", "#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=640x360", "360/index.m3u8",
            "#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080", "1080/index.m3u8"].join("\n"))
        pages.set("https://cdn.example/ep/360/index.m3u8", media)
        pages.set("https://cdn.example/ep/480/index.m3u8", media)
        answer = async () => ({ videoSources: [{ server: "First", url: master, quality: "auto", type: "m3u8" }] })
        expect(await wish("480p")).toEqual({ url: "https://cdn.example/ep/360/0.ts", quality: "360p" })
        // the next try after a restart of the app: the source offers the wanted height now
        t.send(failedEvent("105333-1-sub", "CONNECTION"))
        await reaches("105333-1-sub", "queued")
        await forgetOfflineService()
        pages.set(master, `${pages.get(master)}\n#EXT-X-STREAM-INF:BANDWIDTH=1500000,RESOLUTION=854x480\n480/index.m3u8`)
        now += RETRY_PAUSES_MS[0]! + 1
        await lookAgain()
        await reaches("105333-1-sub", "downloading")
        expect(t.requests.at(-1)!.url).toBe("https://cdn.example/ep/480/0.ts")
        expect((await itemOf("105333-1-sub"))?.quality).toBe("480p")
    })

    it("an episode saved before the height was noted claims none", async () => {
        answer = sources("1080p")
        await wish("480p")
        t.send({ type: "done", id: "105333-1-sub", bytes: 5, resumedFrom: 0 })
        await reaches("105333-1-sub", "ready")
        expect((await itemOf("105333-1-sub"))?.quality).toBe("1080p")
        await forgetOfflineService()
        const db = await database!
        const stored = (await db.select().from(offlineItems))[0]!
        await db.update(offlineItems).set({ item: { ...(stored.item as Record<string, unknown>), quality: "480p" }, source: {} })
        expect(await itemOf("105333-1-sub")).toMatchObject({ status: "ready", quality: "Auto" })
    })
})

describe("a queue that lasts", () => {
    const numbers = (count: number) => Array.from({ length: count }, (_, index) => index + 1)
    const idOfEpisode = (number: number) => `105333-${number}-sub`
    const rowsOnDisk = async () => (await database!).select().from(offlineItems)
    const run = async (statement: string) => (await openDatabaseSync("core.db").prepareAsync(statement)).executeForRawResultAsync([])
    const notices = () => {
        const told: string[] = []
        t.device.notify = (item, outcome) => void told.push(`${outcome} ${item.id}`)
        return told
    }
    const german = (name: string, more: Record<string, unknown> = {}) => ({ server: "German", audioLanguages: ["de"], headers: {}, url: `https://${name}.example/1.mp4`, quality: "1080p", type: "mp4", ...more })
    const loaded = () => t.requests.at(-1)?.parts?.[0]?.url

    it("counts the tries of sources that all rest, instead of asking them in a circle (1)", async () => {
        answer = async () => ({ videoSources: [german("best"), german("spare")] })
        await offlineBatch(environment(), batch([1], { server: "German", quality: "1080p" }))
        const refuse = async () => {
            await reaches(idOfEpisode(1), "downloading")
            t.send({ ...failedEvent(idOfEpisode(1), "SOURCE_REFUSED", 429), retryAfterMs: 3_500_000 } as LoaderEvent)
            await settled()
        }
        await refuse()
        await refuse()
        expect(await statusOf(idOfEpisode(1))).toBe("queued")
        now += LONGEST_WAIT_MS + 1
        await lookAgain()
        // both still rest: one is asked all the same, and its refusal is a try
        await refuse()
        expect(t.requests).toHaveLength(3)
        expect(await statusOf(idOfEpisode(1))).toBe("queued")
        expect((await rowsOnDisk())[0]).toMatchObject({ tries: 2, retryAt: now + LONGEST_WAIT_MS })
    })

    it("goes to the next source when the playlist itself is refused (2)", async () => {
        answer = async () => ({ videoSources: [german("best", { url: "https://best.example/1.m3u8", type: "m3u8" }), german("spare")] })
        pages.set("https://best.example/1.m3u8", 403)
        await offlineBatch(environment(), batch([1], { server: "German", quality: "1080p" }))
        for (const pause of RETRY_PAUSES_MS.slice(0, 2)) {
            await settled()
            now += pause + 1
            await lookAgain()
        }
        await reaches(idOfEpisode(1), "downloading")
        expect(loaded()).toBe("https://spare.example/1.mp4")
    })

    /** Every episode on its way loses its connection, until the queue starts no more */
    const breakAll = async () => {
        for (let round = 0; round < 20; round++) {
            await settled()
            const items = (await offlineSnapshot(environment())).items.filter(item => item.status === "downloading")
            if (items.length === 0) return
            for (const item of items) t.send(failedEvent(item.id, "CONNECTION"))
        }
    }

    it("waits as a whole when one episode after the other finds no connection, and says it once (3)", async () => {
        const told = notices()
        await offlineBatch(environment(), batch(numbers(8)))
        for (let round = 0; round < 7; round++) {
            await breakAll()
            now += LONGEST_WAIT_MS + 1
            await lookAgain()
        }
        await breakAll()
        const { items } = await offlineSnapshot(environment())
        expect(items.map(item => item.status)).toEqual(numbers(8).map(() => "queued"))
        expect(told).toHaveLength(1)
        // no more than three episodes of a round were asked for it
        expect(t.requests.length).toBeLessThan(30)

        // the same network told again changes nothing; another one wakes the queue at once
        const before = t.requests.length
        t.setNetwork({ ...WIFI })
        await settled()
        expect(t.requests).toHaveLength(before)
        t.setNetwork(MOBILE)
        await vi.waitFor(() => expect(t.requests).toHaveLength(before + AT_ONCE))
    })

    it("one dead episode between good ones fails alone (3)", async () => {
        await offlineBatch(environment(), batch(numbers(2)))
        for (let round = 0; round <= RETRY_PAUSES_MS.length; round++) {
            await reaches(idOfEpisode(1), "downloading")
            t.send({ type: "progress", id: idOfEpisode(2), bytes: 1000 * (round + 1), total: 1_000_000 } as LoaderEvent)
            t.send(failedEvent(idOfEpisode(1), "CONNECTION"))
            await settled()
            now += LONGEST_WAIT_MS + 1
            await lookAgain()
        }
        expect(await itemOf(idOfEpisode(1))).toMatchObject({ status: "failed", failure: "CONNECTION" })
        expect(await statusOf(idOfEpisode(2))).toBe("downloading")
    })

    it("holds at a full storage with one notice, and goes on after Retry and at the next start (4)", async () => {
        const told = notices()
        await offlineBatch(environment(), batch(numbers(5)))
        await reaches(idOfEpisode(2), "downloading")
        t.send(failedEvent(idOfEpisode(1), "STORAGE_FULL"))
        t.send(failedEvent(idOfEpisode(2), "STORAGE_FULL"))
        await settled()
        await lookAgain()
        await settled()
        expect((await offlineSnapshot(environment())).items.map(item => item.status).sort()).toEqual(["failed", "queued", "queued", "queued", "queued"])
        expect(told).toEqual([`failed ${idOfEpisode(1)}`])
        expect(t.requests).toHaveLength(2)
        await offlineAction(environment(), { id: idOfEpisode(1), action: "retry" })
        await vi.waitFor(() => expect(t.requests).toHaveLength(4))
        t.send(failedEvent(idOfEpisode(1), "STORAGE_FULL"))
        await reaches(idOfEpisode(1), "failed")
        await forgetOfflineService()
        await offlineSnapshot(environment())
        await vi.waitFor(() => expect(t.requests.length).toBeGreaterThan(4))
    })

    it("goes on after something was removed from a full storage (4)", async () => {
        await offlineBatch(environment(), batch(numbers(3)))
        await reaches(idOfEpisode(2), "downloading")
        t.send(failedEvent(idOfEpisode(1), "STORAGE_FULL"))
        await reaches(idOfEpisode(1), "failed")
        await settled()
        expect(t.requests).toHaveLength(2)
        await offlineAction(environment(), { id: idOfEpisode(1), action: "remove" })
        await reaches(idOfEpisode(3), "downloading")
    })

    it("asks the provider when the player's own address has run out and the request named one (7)", async () => {
        await offlineDownload(environment(), direct({ provider: "prov", server: "First" }))
        await reaches("7-3-sub", "downloading")
        t.send(failedEvent("7-3-sub", "SOURCE_REFUSED", 403))
        await reaches("7-3-sub", "queued")
        now += RETRY_PAUSES_MS[0]! + 1
        await lookAgain()
        await reaches("7-3-sub", "downloading")
        expect(asked).toEqual([{ episodeNumber: 3, refresh: true }])
        expect(t.requests.at(-1)?.parts?.map(part => part.url)).toContain("https://cdn.example/3.mp4")
    })

    it("puts hundreds of episodes in with a handful of statements, in their order (5)", async () => {
        await offlineSnapshot(environment())
        const db = await database!
        const insert = vi.spyOn(db, "insert")
        const select = vi.spyOn(db, "select")
        t.setNetwork({ known: true, connected: false, metered: false })
        expect(await offlineBatch(environment(), batch(numbers(700)))).toBe(700)
        expect(insert.mock.calls.length).toBeLessThan(10)
        expect(select.mock.calls.length).toBeLessThan(10)
        insert.mockRestore()
        select.mockRestore()
        await forgetOfflineService()
        expect((await offlineSnapshot(environment())).items.map(item => Number(item.episode))).toEqual(numbers(700))
    })

    it("a batch that cannot be written down leaves the queue as it was (5)", async () => {
        await offlineBatch(environment(), batch([1]))
        await reaches(idOfEpisode(1), "downloading")
        await run("CREATE TRIGGER full_storage BEFORE INSERT ON offline_items WHEN NEW.id = '105333-3-sub' BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END")
        await expect(offlineBatch(environment(), batch([2, 3, 4]))).rejects.toThrow()
        await run("DROP TRIGGER full_storage")
        const shown = (await offlineSnapshot(environment())).items.map(item => item.id)
        expect(shown).toEqual([idOfEpisode(1)])
        expect((await rowsOnDisk()).map(row => row.id)).toEqual(shown)
    })

    it("a stream's measured size outlasts a restart (11)", async () => {
        pages.set("https://cdn.example/1.m3u8", "#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\na.ts\n#EXTINF:10,\nb.ts\n#EXT-X-ENDLIST\n")
        for (const part of ["a", "b"]) pieces.set(`https://cdn.example/${part}.ts`, "bytes 0-0/5000000")
        answer = async () => ({ videoSources: [{ server: "First", headers: {}, url: "https://cdn.example/1.m3u8", quality: "auto", type: "m3u8", subtitles: [] }] })
        await offlineBatch(environment(), batch([1]))
        await vi.waitFor(async () => expect((await itemOf(idOfEpisode(1)))?.size).toBeGreaterThan(0))
        const size = (await itemOf(idOfEpisode(1)))!.size
        await settled()
        await forgetOfflineService()
        t.statuses.set(idOfEpisode(1), { state: "running", bytes: 10, total: null } as unknown as LoaderStatus)
        expect((await itemOf(idOfEpisode(1)))?.size).toBe(size)
    })

    const fullStorage = async () => {
        await run("CREATE TRIGGER full_storage BEFORE INSERT ON offline_items BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END")
        return () => run("DROP TRIGGER full_storage")
    }

    it("pause and the Wi-Fi rule stop the loader also when the note finds no room (13)", async () => {
        await offlineBatch(environment(), batch([1, 2]))
        await reaches(idOfEpisode(2), "downloading")
        const free = await fullStorage()
        await offlineAction(environment(), { id: idOfEpisode(1), action: "pause" }).catch(() => undefined)
        expect(t.calls).toContain(`cancel ${idOfEpisode(1)}`)
        t.setNetwork({ known: true, connected: false, metered: false })
        await vi.waitFor(() => expect(t.calls).toContain(`cancel ${idOfEpisode(2)}`))
        await free()
    })

    it("starts with a full storage that refuses every note (a)", async () => {
        await offlineBatch(environment(), batch([1, 2, 3]))
        await reaches(idOfEpisode(2), "downloading")
        await forgetOfflineService()
        t.statuses.set(idOfEpisode(1), { state: "done", bytes: 10, total: 10 } as unknown as LoaderStatus)
        const free = await fullStorage()
        expect((await offlineSnapshot(environment())).items).toHaveLength(3)
        await free()
    })

    it("an end told while the start still asks the loader is noticed once (b)", async () => {
        const told = notices()
        await offlineBatch(environment(), batch([1]))
        await reaches(idOfEpisode(1), "downloading")
        await forgetOfflineService()
        t.device.loader.status = async id => {
            t.send({ type: "done", id, bytes: 1000, resumedFrom: 0 } as LoaderEvent)
            await settled()
            return { state: "done", bytes: 1000, total: 1000 } as unknown as LoaderStatus
        }
        await reaches(idOfEpisode(1), "ready")
        await settled()
        expect(told).toEqual([`finished ${idOfEpisode(1)}`])
    })

    it("builds only the entries anew that changed (6)", async () => {
        await offlineBatch(environment(), batch(numbers(5)))
        await reaches(idOfEpisode(2), "downloading")
        const before = (await offlineSnapshot(environment())).items
        t.send({ type: "progress", id: idOfEpisode(1), bytes: 500, total: 1000 } as LoaderEvent)
        const after = (await offlineSnapshot(environment())).items
        expect(after[0]).not.toBe(before[0])
        expect(after[0]?.bytes).toBe(500)
        for (const index of [1, 2, 3, 4]) expect(after[index]).toBe(before[index])
    })

    it("one action goes to several episodes with one answer to the screens; those that are gone are passed over (ids)", async () => {
        await offlineBatch(environment(), batch(numbers(5)))
        await reaches(idOfEpisode(2), "downloading")
        await settled()
        const ids = [...numbers(5).map(idOfEpisode), "105333-77-sub"]
        const told = () => events.filter(event => event.type === OFFLINE_EVENT).length
        for (const [action, status] of [["pause", "paused"], ["remove", undefined]] as const) {
            events.length = 0
            expect(await offlineAction(environment(), { ids, action })).toBe(true)
            for (const id of ids.slice(0, 5)) expect(await statusOf(id)).toBe(status)
            await settled()
            expect(told(), action).toBe(1)
        }
        expect(await rowsOnDisk()).toHaveLength(0)
        expect(t.calls.filter(call => call.startsWith("cancel"))).toEqual(expect.arrayContaining([`cancel ${idOfEpisode(1)}`, `cancel ${idOfEpisode(2)}`]))
        expect(t.requests, "nothing starts in between").toHaveLength(2)
        expect(await offlineAction(environment(), { ids: ["105333-77-sub"], action: "resume" })).toBe(true)
        await expect(offlineAction(environment(), { id: "105333-77-sub", action: "resume" })).rejects.toThrow("invalid id")
    })

    it("an episode whose removal failed can be queued again", async () => {
        await offlineBatch(environment(), batch([1]))
        await reaches(idOfEpisode(1), "downloading")
        await run("CREATE TRIGGER no_delete BEFORE DELETE ON offline_items BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END")
        await expect(offlineAction(environment(), { id: idOfEpisode(1), action: "remove" })).rejects.toThrow()
        expect(await statusOf(idOfEpisode(1))).toBe("downloading")
        expect(await offlineBatch(environment(), batch([1, 2]))).toBe(1)
        await run("DROP TRIGGER no_delete")
    })
})
