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
import { ADDON_NO_MAPPING, ADDON_NO_STREAMS, isStremioProvider } from "./provider"

const KEY = "user-key-91bd"
const MEDIA = { id: 21, idMal: 5, format: "TV", status: "FINISHED", episodes: 3, title: { romaji: "Test anime", english: "Test anime" }, coverImage: { large: "https://img.test/c.jpg" } }
const MANIFEST = { id: "test.addon", name: "Test addon", version: "1.0.0", resources: [{ name: "stream", types: ["series"], idPrefixes: ["anilist:"] }], types: ["series"] }
const HASH = "0123456789abcdef0123456789abcdef01234567"

let secrets: Map<string, string>
let database: Promise<CoreDatabase> | null
let now: number
let asked: string[]
let streamStatus: number
let streams: unknown[]
let core: CoreEnvironment
let environment: StreamEnvironment

const answer = (status: number, body: unknown) => ({ status, headers: { get: () => "application/json" }, text: async () => JSON.stringify(body) })

const fetch: HttpFetch = async url => {
    if (url.startsWith("https://graphql.anilist.co")) return answer(200, { data: { Media: MEDIA } })
    if (url.endsWith("/manifest.json")) return answer(200, MANIFEST)
    if (url.includes("/stream/")) {
        asked.push(url)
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
