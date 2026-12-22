import { beforeEach, describe, expect, it } from "vitest"

import { sqlDriverFor } from "@/api/client/core-database"
import { type CoreDatabase, openCoreDatabase } from "@/core/database/database"
import { CoreError } from "@/core/errors"
import { NEEDS_USER_TEXT, type StreamEnvironment, failureOf } from "@/core/streams/onlinestream"

import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import type { HostClient } from "../client"
import type { HostErrorKind } from "../types"
import { type AniyomiEpisode, type AniyomiVideo, CLOUDFLARE_FAILED_TEXT, type RecordedCall, hostBridge, recordedClient } from "./bridge"
import recording from "./provider.invented.json"
import {
    ANIYOMI_PREFIX,
    type EpisodeServer,
    SEASON_PICK_TEXT,
    aniyomiProvider,
    animeOf,
    episodeOf,
    episodesOf,
    isAniyomiId,
    listingOf,
    recognizedNumber,
    searchResultOf,
    serversOf,
    sourceIdOf,
    sourceTypeOf,
} from "./provider"
import { getExtension, saveExtension } from "./store"

const SOURCE = "9223372036854775807"
const ID = ANIYOMI_PREFIX + SOURCE
const bridge = hostBridge(recordedClient(recording as unknown as RecordedCall[]))

const paused: string[] = []
const environment = { core: { pause: async (what: string) => void paused.push(what), now: () => 0 } } as unknown as StreamEnvironment

function video(fields: Partial<AniyomiVideo>): AniyomiVideo {
    return { url: "https://cdn.example.invalid/v.mp4", title: "720p", hoster: "Hoster", headers: {}, subtitles: [], audios: [], mpvArgs: [], needsHostServer: false, ...fields }
}

function episode(fields: Partial<AniyomiEpisode>): AniyomiEpisode {
    return { url: "/e", name: "", number: -1, ...fields }
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
    return promise.then(() => { throw new Error("did not fail") }, (error: unknown) => error)
}

describe("ids", () => {
    it("keeps the source id as text and knows the prefix", () => {
        expect(isAniyomiId(ID)).toBe(true)
        expect(isAniyomiId(ANIYOMI_PREFIX)).toBe(false)
        expect(isAniyomiId("some-js-provider")).toBe(false)
        expect(sourceIdOf(ID)).toBe(SOURCE)
        expect(() => sourceIdOf("other")).toThrow(CoreError)
        expect(listingOf({ id: SOURCE, name: "Test Source", lang: "en" })).toEqual({ id: ID, name: "Test Source", lang: "en", episodeServers: [], supportsDub: false })
    })

    it("builds the anime again from the search result's id", () => {
        const anime = { url: "/anime/1", title: "Täst \"Anime\"", memo: "{\"a\":1}" }
        const result = searchResultOf({ ...anime, thumbnail: "https://media.example.invalid/1.jpg" })
        expect(result).toMatchObject({ title: anime.title, url: anime.url, subOrDub: "both" })
        expect(animeOf(result.id)).toEqual(anime)
        expect(animeOf(searchResultOf({ url: "/s", title: "S", fetchType: "seasons" }).id)).toEqual({ url: "/s", title: "S", fetchType: "seasons" })
        expect(animeOf(searchResultOf({ url: "/n", title: "" }).id)).toEqual({ url: "/n", title: "" })
        expect(() => animeOf("not json")).toThrow(CoreError)
        expect(() => animeOf("{\"t\":\"no url\"}")).toThrow(CoreError)
    })
})

describe("episode numbers", () => {
    it("takes the source's number when it gave one", () => {
        expect(episodeOf(episode({ number: 7, name: "Episode 9" }), 1).number).toBe(7)
        expect(episodeOf(episode({ number: 0, name: "Episode 9" }), 1).number).toBe(0)
    })

    it("recognizes the number in the name", () => {
        expect(episodeOf(episode({ name: "Episode 12" }), 1).number).toBe(12)
        expect(recognizedNumber("Test Anime 2", "Test Anime 2 - Episode 5")).toBe(5)
        expect(recognizedNumber("", "Season 2 Ep. 4")).toBe(4)
        expect(recognizedNumber("", "Episode 3.5")).toBe(3.5)
        expect(recognizedNumber("", "Episode 4 Special")).toBeCloseTo(4.97)
        expect(recognizedNumber("", "Episode 1b")).toBe(1.2)
        expect(recognizedNumber("", "Pilot")).toBe(-1)
    })

    it("falls back to the position, and keeps the whole episode as raw", () => {
        const pilot = episode({ url: "/p", name: "Pilot" })
        expect(episodeOf(pilot, 3)).toEqual({ id: "/p", number: 3, url: "/p", title: "Pilot", raw: pilot })
        expect(episodeOf(episode({ url: "/x" }), 1).title).toBeUndefined()
    })

    it("counts positions from the oldest and leaves out specials with a decimal", () => {
        const list = [episode({ url: "/c", name: "Finale" }), episode({ url: "/s", name: "Episode 1.5" }), episode({ url: "/a", name: "Start" })]
        expect(episodesOf(list).map(item => [item.url, item.number])).toEqual([["/c", 3], ["/a", 1]])
        expect(episodesOf([])).toEqual([])
    })
})

describe("videos", () => {
    it("reads the type from the address's ending", () => {
        expect(sourceTypeOf("https://cdn.example.invalid/a/master.m3u8")).toBe("m3u8")
        expect(sourceTypeOf("https://cdn.example.invalid/a/MASTER.M3U8?x=.mp4")).toBe("m3u8")
        expect(sourceTypeOf("https://cdn.example.invalid/a/v.mp4#t=3")).toBe("mp4")
        expect(sourceTypeOf("https://cdn.example.invalid/a/play?f=v.mp4")).toBe("unknown")
        expect(sourceTypeOf("https://cdn.example.invalid/a/v.mkv")).toBe("unknown")
    })

    it("groups by hoster and headers, in the source's order", () => {
        const servers = serversOf([
            video({ url: "https://a.example.invalid/1.m3u8", title: "1080p", hoster: "A", headers: { Referer: "r", Cookie: "c" }, subtitles: [{ url: "s1", lang: "English" }, { url: "s2", lang: "German" }] }),
            video({ url: "https://b.example.invalid/1.mp4", title: "B", hoster: "B" }),
            video({ url: "https://a.example.invalid/2.mp4", title: "720p", hoster: "A", headers: { Cookie: "c", Referer: "r" } }),
            video({ url: "https://a.example.invalid/3", title: "mirror", hoster: "A", headers: { Referer: "other" } }),
            video({ url: "https://x.example.invalid/4.mp4", title: "", hoster: "", resolution: 480 }),
        ])
        expect(servers.map(server => [server.server, server.headers, server.videoSources.map(source => source.quality)])).toEqual([
            ["A", { Referer: "r", Cookie: "c" }, ["1080p", "720p"]],
            ["B", {}, ["B"]],
            ["A", { Referer: "other" }, ["mirror"]],
            ["Video", {}, ["480p"]],
        ])
        expect(servers[0]!.videoSources[0]).toEqual({
            url: "https://a.example.invalid/1.m3u8",
            type: "m3u8",
            quality: "1080p",
            subtitles: [{ id: "0", url: "s1", language: "English", isDefault: true }, { id: "1", url: "s2", language: "German", isDefault: false }],
        })
    })

    it("keeps videos behind the extension's own server and with separate audio, in the source's order", () => {
        const servers = serversOf([
            video({ hoster: "Local", needsHostServer: true }),
            video({ hoster: "Split", audios: [{ url: "a.m4a", lang: "ja" }] }),
            video({ hoster: "Plain" }),
        ])
        expect(servers.map(server => server.server)).toEqual(["Local", "Split", "Plain"])
        expect(serversOf([])).toEqual([])
    })

    it("hands separate audio on as audioTracks and the mpv options as given; a plain video has neither field", () => {
        const [split, plain] = serversOf([
            video({ hoster: "Split", audios: [{ url: "a.m4a", lang: "ja" }, { url: "b.m4a", lang: "en" }], mpvArgs: [["referrer", "https://r.example.invalid/"]] }),
            video({ hoster: "Plain" }),
        ])
        expect(split!.videoSources[0]!.audioTracks).toEqual([{ url: "a.m4a", language: "ja" }, { url: "b.m4a", language: "en" }])
        expect(split!.videoSources[0]!.mpvOptions).toEqual([["referrer", "https://r.example.invalid/"]])
        expect(plain!.videoSources[0]).not.toHaveProperty("audioTracks")
        expect(plain!.videoSources[0]).not.toHaveProperty("mpvOptions")
    })
})

describe("the provider over the recorded host", () => {
    it("lists the sources with an id", async () => {
        expect((await bridge.sources()).map(listingOf)).toEqual([{ id: ID, name: "Test Source", lang: "en", episodeServers: [], supportsDub: false }])
    })

    it("searches, finds the episodes and the servers of one", async () => {
        const provider = await aniyomiProvider(environment, ID, bridge)
        expect(provider.id).toBe(ID)
        const results = await provider.call<{ id: string; title: string }[]>("search", { media: {}, query: "test anime", dub: false })
        expect(results.map(result => result.title)).toEqual(["Test Anime", "Test Anime Seasons Season 1", "Test Anime Seasons Season 2"])
        expect(await provider.call("search", { query: "nothing" })).toEqual([])

        const episodes = await provider.call<(ReturnType<typeof episodeOf>)[]>("findEpisodes", results[0]!.id)
        expect(episodes.map(item => [item.url, item.number])).toEqual([["/anime/1/ep3", 3], ["/anime/1/ep2", 2], ["/anime/1/ep1", 1]])

        const servers = await provider.call<EpisodeServer[]>("findEpisodeServer", episodes[1], "")
        expect(servers.map(server => [server.server, server.headers.Referer, server.videoSources.map(source => source.type)])).toEqual([
            ["Hoster A", "https://site.example.invalid/", ["m3u8", "mp4"]],
            ["Hoster A", "https://mirror.example.invalid/", ["unknown"]],
            ["Hoster B", undefined, ["m3u8"]],
            ["Hoster C", undefined, ["mp4"]],
        ])
        expect(servers[2]!.videoSources[0]!.url).toBe("http://127.0.0.1:8080/ep2.m3u8")
        expect(servers[3]!.videoSources[0]!.audioTracks).toEqual([{ url: "https://cdn-c.example.invalid/ep2/audio.m4a", language: "Japanese" }])
        expect(await provider.call("findEpisodeServer", episodes[2], "")).toEqual([])
        expect(await provider.call("getSettings")).toEqual({ episodeServers: [], supportsDub: false })
        expect(paused).toContain(`streams: ${ID} findEpisodes`)
    })

    it("says so for seasons; a video with separate audio only plays with it", async () => {
        const provider = await aniyomiProvider(environment, ID, bridge)
        const seasons = searchResultOf({ url: "/anime/2", title: "Test Anime Seasons", fetchType: "seasons" }).id
        const error = await rejection(provider.call("findEpisodes", seasons))
        expect(error).toBeInstanceOf(CoreError)
        expect((error as CoreError).message).toBe(`${ID}: ${SEASON_PICK_TEXT}`)
        const episodes = await provider.call<(ReturnType<typeof episodeOf>)[]>("findEpisodes", searchResultOf({ url: "/anime/1", title: "Test Anime", memo: "{\"slug\":\"test-anime\"}" }).id)
        const servers = await provider.call<EpisodeServer[]>("findEpisodeServer", episodes[0], "")
        expect(servers.map(server => [server.server, server.videoSources[0]!.audioTracks])).toEqual([
            ["Hoster C", [{ url: "https://cdn-c.example.invalid/ep3/audio.m4a", language: "Japanese" }]],
        ])
    })

    it("hands host failures to failureOf in its known forms", async () => {
        const provider = await aniyomiProvider(environment, ID, bridge)
        const cloudflare = await rejection(provider.call("search", { query: "check" }))
        // a host source: its own sentence, not the one that sends a JS extension's check to the user
        expect(cloudflare).toBeInstanceOf(CoreError)
        expect(failureOf(ID, "search", cloudflare).message).toBe(`${ID}: ${CLOUDFLARE_FAILED_TEXT}`)
        expect(failureOf(ID, "search", cloudflare).message).not.toContain(NEEDS_USER_TEXT)
        expect((cloudflare as CoreError).status).toBe(503)
        const slow = await rejection(provider.call("search", { query: "slow" }))
        expect(failureOf(ID, "search", slow).message).toBe(`${ID}: search took too long`)
        const unknown = await rejection(provider.call("search", { query: "not recorded" }))
        expect(failureOf(ID, "search", unknown).message).toMatch(/search failed \(unsupported\)/)
        expect(await rejection(provider.call("findEpisodeServer", { id: "/x" }, ""))).toBeInstanceOf(CoreError)
        expect(await rejection(provider.call("nothing"))).toBeInstanceOf(CoreError)
        await expect(aniyomiProvider(environment, "js-provider", bridge)).rejects.toThrow(CoreError)
    })
})

describe("the crash count of an extension", () => {
    const PKG = "ext.one"
    let database: CoreDatabase

    beforeEach(async () => {
        forgetDatabases()
        database = await openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => 1000)
        await saveExtension(database, {
            pkg: PKG, repoId: "r1", name: PKG, lang: "en", versionCode: 1, versionName: "14.1", libVersion: "14", fingerprint: "a".repeat(64),
            nsfw: false, sources: [{ id: SOURCE, name: "One", lang: "en" }], apkPath: "/ext/one.apk", enabled: true, crashes: 0, installedAt: 1000,
        })
    })

    // a search the host ends with `kind`; null: it answers
    async function search(kind: HostErrorKind | null): Promise<unknown> {
        const host = {
            call: async () => (kind ? { ok: false, kind, message: "process died" } : { ok: true, json: '{"animes":[],"hasNextPage":false}', filePath: null }),
        } as unknown as HostClient
        const core = { ...environment.core, database: async () => database }
        const provider = await aniyomiProvider({ core } as unknown as StreamEnvironment, ID, hostBridge(host), PKG)
        return provider.call("search", { query: "x" }).catch((error: unknown) => error)
    }
    const crashes = async () => (await getExtension(database, PKG))?.crashes

    it("counts its own crash, but not going down with the process of another call", async () => {
        expect(await search("crashed")).toBeInstanceOf(CoreError)
        expect(await crashes()).toBe(1)
        expect((await search("restarted") as CoreError).message).toBe(`${ID}: search failed (restarted): process died`)
        expect(await crashes()).toBe(1)
        await search("timeout")
        expect(await crashes()).toBe(1)
    })

    it("starts again at 0 after an answer", async () => {
        await search("crashed")
        await search("crashed")
        expect(await crashes()).toBe(2)
        expect(await search(null)).toEqual([])
        expect(await crashes()).toBe(0)
    })
})
