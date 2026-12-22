// geschrieben nach: öffentliche Doku des Stremio-Addon-SDK (https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/requests/defineStreamHandler.md) und dem Plan Seanime_Stremio_Streams_Plan.md §7; Aufbau wie streams/onlinestream.test.ts; alle Werte erfunden, kein Netz

import { beforeEach, describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import type { HttpFetch } from "../anilist/client"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { CoreError } from "../errors"
import type { ExtensionPlace } from "../extensions/manage/installed"
import type { CoreEnvironment } from "../registry"
import { SOURCES_KEEP_MS, type StreamEnvironment, episodeList, episodeSource, forgetStreamCache, getMapping, manualMapping, manualSearch } from "../streams/onlinestream"
import { addAddon, updateAddon } from "./addons"
import { ADDON_TIMEOUT, ADDON_UNREACHABLE } from "./client"
import { ADDON_NO_MAPPING, ADDON_NO_STREAMS, isStremioProvider } from "./provider"

const KEY = "user-key-91bd"
const MEDIA = { id: 21, idMal: 5, format: "TV", status: "FINISHED", episodes: 3, title: { romaji: "Test anime", english: "Test anime" }, coverImage: { large: "https://img.test/c.jpg" } }
const MANIFEST = { id: "test.addon", name: "Test addon", version: "1.0.0", resources: [{ name: "stream", types: ["series"], idPrefixes: ["anilist:"] }], types: ["series"] }
/** ani.zip's answer of a third season: every number the addons know, episode 2 is S3E2 */
const ANI_ZIP = {
    titles: { en: "Test anime" }, episodes: { "2": { episodeNumber: 2, seasonNumber: 3, title: { en: "Two" } } }, episodeCount: 3, specialCount: 0,
    mappings: { kitsu_id: 45, mal_id: 5, anidb_id: 69, imdb_id: "tt0000042", themoviedb_id: "378", thetvdb_id: 817 },
}
const HASH = "0123456789abcdef0123456789abcdef01234567"

let secrets: Map<string, string>
let database: Promise<CoreDatabase> | null
let now: number
let asked: string[]
let streamStatus: number
let streams: unknown[]
let aniZip: unknown
let idPrefixes: string[] | undefined
/** what the addon does for one id instead of answering with `streams` */
let forId: Record<string, () => { status: number, streams: unknown[] }>
let core: CoreEnvironment
let environment: StreamEnvironment

const answer = (status: number, body: unknown) => ({ status, headers: { get: () => "application/json" }, text: async () => JSON.stringify(body) })

const idOf = (url: string) => url.slice(url.lastIndexOf("/") + 1, -".json".length)

const fetch: HttpFetch = async url => {
    if (url.startsWith("https://graphql.anilist.co")) return answer(200, { data: { Media: MEDIA } })
    if (url.startsWith("https://api.ani.zip") && aniZip) return answer(200, aniZip)
    if (url.endsWith("/manifest.json")) return answer(200, { ...MANIFEST, resources: [{ name: "stream", types: ["series"], idPrefixes }] })
    if (url.includes("/stream/")) {
        asked.push(url)
        const own = forId[idOf(url)]?.()
        if (own) return answer(own.status, { streams: own.streams })
        return answer(streamStatus, { streams })
    }
    throw new TypeError("Network request failed")
}

beforeEach(async () => {
    forgetDatabases()
    forgetStreamCache()
    secrets = new Map()
    database = null
    now = 1_000_000
    asked = []
    streamStatus = 200
    aniZip = null
    idPrefixes = ["anilist:"]
    forId = {}
    streams = [{ url: "https://cdn.test/one.mp4", name: "Addon\n1080p", description: "First file" }, { infoHash: HASH, fileIdx: 2, name: "Addon", title: "Torrent file" }]
    core = {
        fetch,
        secret: async (name: string) => secrets.get(name) ?? null,
        keepSecret: async (name: string, value: string | null) => void (value === null ? secrets.delete(name) : secrets.set(name, value)),
        database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => now),
        now: () => now,
        pause: async () => undefined,
    }
    environment = { manage: { place: {} as ExtensionPlace, database: core.database, fetch, now: core.now }, core }
    await addAddon(core, { url: `https://addon.test/${KEY}/manifest.json` })
})

const SOURCE = { mediaId: 21, episodeNumber: 2, provider: "stremio-addon:1", dubbed: false }

async function failureOf(promise: Promise<unknown>): Promise<CoreError> {
    try {
        await promise
    }
    catch (error) {
        if (error instanceof CoreError) return error
        throw error
    }
    throw new Error("did not fail")
}

describe("stream addons as online streaming providers", () => {
    it("knows its providers by the id's beginning", () => {
        expect(isStremioProvider("stremio-addon:3")).toBe(true)
        expect(isStremioProvider("stream")).toBe(false)
        expect(isStremioProvider(undefined)).toBe(false)
    })

    it("lists the app's own episodes, without asking the addon", async () => {
        const list = await episodeList(environment, { mediaId: 21, dubbed: false, provider: "stremio-addon:1" }) as { episodes: { number: number, title: string, image?: string, metadata?: { progressNumber?: number } }[], media: { id: number } }
        expect(list.episodes.map(episode => episode.number)).toEqual([1, 2, 3])
        expect(list.episodes[0]!.metadata?.progressNumber).toBe(1)
        expect(list.episodes[0]!.image).toBeTruthy()
        expect(list.media.id).toBe(21)
        expect(asked).toEqual([])
    })

    it("gives the sources and torrents and keeps them for 10 minutes; refresh asks anew", async () => {
        const first = await episodeSource(environment, SOURCE) as { number: number, videoSources: { url: string, quality: string, server: string }[], servers: unknown[], torrents: { infoHash: string, fileIndex: number | null }[] }
        expect(asked).toEqual(["https://addon.test/user-key-91bd/stream/series/anilist:21:2.json"])
        expect(first.number).toBe(2)
        expect(first.videoSources.map(source => [source.url, source.quality, source.server])).toEqual([["https://cdn.test/one.mp4", "1080p", "Test addon"]])
        expect(first.servers).toEqual([{ server: "Test addon", status: "available" }])
        expect(first.torrents.map(torrent => [torrent.infoHash, torrent.fileIndex])).toEqual([[HASH, 2]])
        now += SOURCES_KEEP_MS - 1
        expect(await episodeSource(environment, SOURCE)).toEqual(first)
        expect(asked.length).toBe(1)
        await episodeSource(environment, { ...SOURCE, refresh: true })
        expect(asked.length).toBe(2)
        now += SOURCES_KEEP_MS + 1
        await episodeSource(environment, SOURCE)
        expect(asked.length).toBe(3)
    })

    it("gives an mp4 and an m3u8 of the addon both as choices, also when they have the same quality", async () => {
        streams = [
            { url: "https://cdn.test/one.mp4", name: "Addon\n1080p" },
            { url: "https://cdn.test/two/index.m3u8", name: "Addon\n720p" },
            { url: "https://cdn.test/three/index.m3u8?token=x", name: "Addon\n1080p" },
        ]
        const source = await episodeSource(environment, SOURCE) as { videoSources: { url: string, quality: string, type: string, server: string }[], servers: unknown[] }
        expect(source.videoSources.map(video => [video.quality, video.type])).toEqual([["1080p", "mp4"], ["720p", "m3u8"], ["1080p (2)", "m3u8"]])
        expect(new Set(source.videoSources.map(video => video.quality)).size).toBe(3)
        expect(source.servers).toEqual([{ server: "Test addon", status: "available" }])
    })

    it("does not keep a failure, and says no address in it", async () => {
        streamStatus = 500
        const failure = await failureOf(episodeSource(environment, SOURCE))
        expect(failure.message).not.toContain(KEY)
        expect(failure.message).not.toContain("addon.test")
        streamStatus = 200
        streams = []
        const empty = await failureOf(episodeSource(environment, SOURCE))
        expect([empty.status, empty.message]).toEqual([404, ADDON_NO_STREAMS])
        streams = [{ url: "https://cdn.test/two.mp4", name: "720p" }]
        expect((await episodeSource(environment, SOURCE) as { videoSources: unknown[] }).videoSources.length).toBe(1)
        expect(asked.length).toBe(3)
    })

    it("answers 404 for an addon switched off or unknown", async () => {
        await updateAddon(core, { id: "stremio-addon:1", enabled: false })
        expect((await failureOf(episodeSource(environment, SOURCE))).status).toBe(404)
        expect((await failureOf(episodeList(environment, SOURCE))).status).toBe(404)
        expect((await failureOf(episodeSource(environment, { ...SOURCE, provider: "stremio-addon:9" }))).status).toBe(404)
        expect(asked).toEqual([])
    })

    it("needs no search and no mapping", async () => {
        const request = { mediaId: 21, provider: "stremio-addon:1", query: "x", animeId: "y" }
        expect(await getMapping(environment, request)).toEqual({ animeId: null })
        for (const work of [manualSearch(environment, request), manualMapping(environment, request)]) {
            const failure = await failureOf(work)
            expect([failure.status, failure.message]).toEqual([400, ADDON_NO_MAPPING])
        }
    })
})

describe("a stream addon that has nothing under one id", () => {
    const OTHER = { ...SOURCE, provider: "stremio-addon:2" }
    const FOUND = [{ url: "https://cdn.test/b.mp4", name: "720p" }, { url: "https://cdn.test/a.mp4", name: "1080p" }]
    const found = () => ({ status: 200, streams: FOUND })

    /** a second addon that takes `prefixes` (undefined: any id) and has no streams except for `forId` */
    async function addOther(prefixes: string[] | undefined) {
        aniZip = ANI_ZIP
        idPrefixes = prefixes
        streams = []
        await addAddon(core, { url: "https://other.test/manifest.json" })
    }

    it("asks with the next id the addon takes, and keeps the addon's order", async () => {
        await addOther(["tt", "tmdb:", "tvdb:", "mal:", "kitsu"])
        forId["tt0000042:3:2"] = found
        const source = await episodeSource(environment, OTHER) as { videoSources: { url: string }[] }
        expect(source.videoSources.map(video => video.url)).toEqual(["https://cdn.test/b.mp4", "https://cdn.test/a.mp4"])
        expect(asked.map(idOf)).toEqual(["kitsu:45:2", "tt0000042:3:2"])
    })

    it("asks an addon of the MediaFusion kind (declares mal:, finds only tt) with tt first", async () => {
        await addOther(["tt", "tmdb:", "tvdb:", "mal:"])
        forId["tt0000042:3:2"] = found
        await episodeSource(environment, OTHER)
        expect(asked.map(idOf)).toEqual(["tt0000042:3:2"])
    })

    it("asks a collecting addon (takes every id) with kitsu before anilist", async () => {
        await addOther(undefined)
        forId["kitsu:45:2"] = found
        await episodeSource(environment, OTHER)
        expect(asked.map(idOf)).toEqual(["kitsu:45:2"])
    })

    it("counts an answer of nothing but notes (externalUrl) as empty", async () => {
        await addOther(["kitsu", "tt"])
        forId["kitsu:45:2"] = () => ({ status: 200, streams: [{ name: "[x] Addon", description: "failed", externalUrl: "https://example.test" }] })
        forId["tt0000042:3:2"] = found
        expect((await episodeSource(environment, OTHER) as { videoSources: unknown[] }).videoSources.length).toBe(2)
    })

    it("says the addon's own error when no id has a stream", async () => {
        await addOther(["kitsu", "tt"])
        forId["kitsu:45:2"] = () => ({ status: 200, streams: [{ name: "[❌] Comet", description: "Invalid API key", externalUrl: "https://example.test" }] })
        const failure = await failureOf(episodeSource(environment, OTHER))
        expect([failure.status, failure.message]).toEqual([502, "The addon says: Comet: Invalid API key"])
        expect(asked.length).toBe(2)
        // another id has streams: they are given as before
        forId["tt0000042:3:2"] = found
        expect((await episodeSource(environment, OTHER) as { videoSources: unknown[] }).videoSources.length).toBe(2)
    })

    it("asks at most four times, then says that there are no streams", async () => {
        await addOther(undefined)
        const failure = await failureOf(episodeSource(environment, OTHER))
        expect([failure.status, failure.message]).toEqual([404, ADDON_NO_STREAMS])
        expect(asked.map(idOf)).toEqual(["kitsu:45:2", "anilist:21:2", "tt0000042:3:2", "mal:5:2"])
    })

    it("goes on after a refused id, and says the refusal when nothing is found", async () => {
        await addOther(["kitsu", "tt"])
        forId["kitsu:45:2"] = () => ({ status: 500, streams: [] })
        const failure = await failureOf(episodeSource(environment, OTHER))
        expect([failure.status, failure.message]).toEqual([502, "The addon answered with status 500"])
        forId["tt0000042:3:2"] = found
        expect((await episodeSource(environment, OTHER) as { videoSources: unknown[] }).videoSources.length).toBe(2)
    })

    it("stops when the addon cannot be reached, and does not call it no streams", async () => {
        await addOther(undefined)
        forId["anilist:21:2"] = () => {
            throw new TypeError("Network request failed")
        }
        const failure = await failureOf(episodeSource(environment, OTHER))
        expect([failure.status, failure.message]).toEqual([502, ADDON_UNREACHABLE])
        expect(asked.length).toBe(2)
    })

    it("stops when the time for all ids is over", async () => {
        await addOther(undefined)
        const slow = () => {
            now += 20_000
            return { status: 200, streams: [] }
        }
        forId = { "kitsu:45:2": slow, "anilist:21:2": slow, "tt0000042:3:2": slow }
        const failure = await failureOf(episodeSource(environment, OTHER))
        expect([failure.status, failure.message]).toEqual([504, ADDON_TIMEOUT])
        expect(asked.length).toBe(2)
    })
})
