import { like } from "drizzle-orm"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { serverAnswers } from "../database/schema"
import type { ExtensionPlace } from "../extensions/manage/installed"
import { closeExtensionSandboxes } from "../extensions/manage/manage"
import { nodeSandboxEngine } from "../extensions/sandbox/node-engine"
import { type CoreEnvironment, matchCoreRoute } from "../registry"
import { STORED_LISTS, writeStoredEpisodes } from "./episode-store"
import { forgetKeptAnswers, forgetStreamCache } from "./onlinestream"

/*
 * A made-up provider with a slow site: search 400 ms, episode list 1500 ms, a source 50 ms, its German server 4 s. The
 * episode metadata takes 1500 ms as well. wait.example answers after the given time with how many episodes there are.
 */
const LATE = `
class Provider {
    getSettings() { return { episodeServers: SERVERS, supportsDub: false } }
    async search(opts) {
        console.log("search")
        await fetch("https://wait.example/400")
        return [{ id: "show", title: opts.media.englishTitle, url: "https://site.example/show", subOrDub: "sub" }]
    }
    async findEpisodes(id) {
        console.log("list " + id)
        const [count, address, shift] = (await (await fetch("https://wait.example/1500")).text()).split(" ")
        return Array.from({ length: Number(count) }, (_, index) => ({ id: id + "/" + address + "/" + (index + 1 + Number(shift || 0)), number: index + 1, url: "https://site.example/" + index }))
    }
    async findEpisodeServer(episode, server) {
        console.log("server " + episode.id + " " + JSON.stringify(episode.prefer || null) + (episode.complete ? " complete" : ""))
        await fetch("https://wait.example/" + (server === "german" ? 4000 : 50))
        const [, address] = (await (await fetch("https://wait.example/0")).text()).split(" ")
        if (!episode.id.includes("/" + address + "/")) throw new Error("episode not found")
        return { server: server || "main", headers: {}, partial: PARTIAL && !episode.complete, videoSources: [
            { url: "https://cdn.example/" + (server || "main"), type: "m3u8", quality: "1080p", subtitles: [], audioLanguages: [server === "german" ? "de" : "ja"] }] }
    }
}`
const USER_CONFIG = { version: 1, requiresConfig: false, fields: [{ type: "text", name: "greeting", label: "Greeting", default: "hello" }] }

let place: ExtensionPlace
let environment: CoreEnvironment
let calls: string[]
let now = 1_000_000
let site: string
let opened: number
let limited: boolean
let anilistAsked: number
let airing: object
let install: (version?: string) => void

beforeEach(async () => {
    forgetDatabases()
    await forgetStreamCache()
    calls = []
    // each test an hour later: AniList's rate limit outlives a test
    now += 3_600_000
    site = "3 a"
    opened = 0
    limited = false
    anilistAsked = 0
    airing = {}
    let stamp = 0
    const files = new Map<string, string>()
    install = (version = "1.0.0") => {
        stamp++
        for (const [id, servers, partial] of [["slow", "[]", "false"], ["parts", "[]", "true"], ["voices", `["first", "german"]`, "false"]]) {
            files.set(`${id}.json`, JSON.stringify({
                id, name: id, version, manifestURI: `https://ext.example/${id}.json`, language: "javascript", type: "onlinestream-provider",
                description: "", author: "tester", icon: "", website: "", readme: "", lang: "en", userConfig: USER_CONFIG,
                payload: LATE.replace("SERVERS", servers!).replace("PARTIAL", partial!),
            }))
        }
    }
    install()
    const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
    place = {
        folder: {
            names: async () => [...files.keys()],
            read: async name => files.get(name) ?? null,
            write: async (name, text) => void files.set(name, text),
            remove: async name => void files.delete(name),
            stamp: async name => (files.has(name) ? String(stamp) : null),
        },
        serverCache: async () => null,
        serverCacheStamp: async () => null,
        writeServerCache: async () => undefined,
        customSourceNumbers: async () => ({}),
        serverMappings: async () => [],
        engine: async () => {
            opened++
            return nodeSandboxEngine
        },
        fetch: async url => {
            await wait(Number(url.split("/").pop()))
            return { status: 200, statusText: "OK", url, redirected: false, headers: new Headers(), text: async () => site }
        },
        log: (_id, _level, text) => void calls.push(text),
    }
    let database: Promise<CoreDatabase> | null = null
    environment = {
        fetch: async url => {
            if (!url.includes("graphql.anilist.co")) {
                await wait(1500)
                return { status: 404, headers: { get: () => null }, text: async () => "{}" }
            }
            anilistAsked++
            if (limited) return { status: 429, headers: { get: name => (name.toLowerCase() === "retry-after" ? "50" : null) }, text: async () => "{}" }
            return { status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ data: { Media: {
                id: 105333, title: { romaji: "Dr. STONE", english: "Dr. STONE" }, synonyms: [], episodes: 3, format: "TV", status: "FINISHED", startDate: { year: 2019 }, ...airing,
            } } }) }
        },
        secret: async () => "token",
        database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => now),
        now: () => now,
        pause: async () => undefined,
        extensions: async () => place,
    }
})
afterEach(() => closeExtensionSandboxes(place))

type List = { stale?: boolean, episodes: { number: number }[] }
type Answer = { partial?: boolean, videoSources: { server: string }[] }

function ask<T>(method: string, endpoint: string, body: object): Promise<T> {
    const match = matchCoreRoute(method, `/api/v1/${endpoint}`)!
    return match.route.answer({ path: match.path, query: null, body }, environment) as Promise<T>
}
const list = (more: object = {}, provider = "slow") => ask<List>("POST", "onlinestream/episode-list", { mediaId: 105333, dubbed: false, provider, ...more })
const source = (episodeNumber: number, more: object = {}, provider = "slow") =>
    ask<Answer>("POST", "onlinestream/episode-source", { mediaId: 105333, dubbed: false, provider, episodeNumber, ...more })
const STALE = { acceptsStale: true, episodeNumber: 1 }
const PART = { acceptsPartial: true }
const GERMAN = { audio: ["Deutsch", "de"] }
const names = (answer: Answer) => answer.videoSources.map(item => item.server)
const asked = (start: string) => calls.filter(call => call.startsWith(start))
/** Only the memory goes: the database and the installed extensions stay */
function restart() {
    forgetKeptAnswers()
    closeExtensionSandboxes(place)
    calls = []
}
async function timed<T>(work: Promise<T>): Promise<[T, number]> {
    const start = performance.now()
    return [await work, performance.now() - start]
}

describe("the wish of the user", () => {
    it("a language that comes after 4 s starts, not the first one; without a wish the first starts at once", async () => {
        await list({}, "voices")
        const [first, atOnce] = await timed(source(1, PART, "voices"))
        const [wished, waited] = await timed(source(2, { ...PART, prefer: GERMAN }, "voices"))
        console.info(`[streams] German after 4 s: without a wish ${names(first)} after ${atOnce.toFixed(0)} ms, with it ${names(wished)} after ${waited.toFixed(0)} ms`)
        expect(names(first)).toEqual(["first"])
        expect(atOnce).toBeLessThan(1000)
        expect(names(wished)).toContain("german")
        expect(waited).toBeGreaterThan(3900)
        expect(waited).toBeLessThan(5500)
    }, 20_000)

    it("goes to the extension with the first, the complete and the ahead request, and is absent without one", async () => {
        await list({}, "parts")
        await source(1, { ...PART, prefer: { ...GERMAN, server: "German", quality: "1080p" } }, "parts")
        await source(1, {}, "parts")
        await source(2, { ahead: true, prefer: GERMAN }, "parts")
        await source(3, { ...PART, prefer: { quality: "1080p", audio: [] } }, "parts")
        await source(3, {}, "parts")
        const both = `{"server":"German","audio":["de"]}`
        expect(asked("server")).toEqual([
            `server show/a/1 ${both}`, `server show/a/1 ${both} complete`, `server show/a/2 {"audio":["de"]}`, `server show/a/2 {"audio":["de"]} complete`,
            "server show/a/3 null", "server show/a/3 null complete",
        ])
    }, 20_000)

    it("a partial answer made for another wish is not handed out for this one", async () => {
        await list({}, "voices")
        expect(names(await source(1, PART, "voices"))).toEqual(["first"])
        expect(names(await source(1, { ...PART, prefer: GERMAN }, "voices"))).toContain("german")
        expect(asked("server").filter(call => call.includes("null"))).toHaveLength(2)
        expect(asked("server").filter(call => call.includes(`"de"`))).toHaveLength(2)
    }, 20_000)
})

describe("the episode list over a restart", () => {
    it("comes at once, and the refresh behind it brings the new episode", async () => {
        const [, before] = await timed(list(STALE))
        restart()
        site = "4 a"
        const [stored, after] = await timed(list(STALE))
        console.info(`[streams] list of a slow provider after a restart: ${before.toFixed(0)} ms before, ${after.toFixed(0)} ms after`)
        expect(before).toBeGreaterThan(1900)
        expect(after).toBeLessThan(500)
        expect(stored).toMatchObject({ stale: true, episodes: [{ number: 1 }, { number: 2 }, { number: 3 }] })
        const fresh = await list({ background: true })
        expect(fresh.stale).toBeUndefined()
        expect(fresh.episodes).toHaveLength(4)
        // the entry is known: no second search
        expect(calls).toEqual(["list show"])
    }, 20_000)

    it("is not taken for an episode it lacks, nor without being asked for", async () => {
        await list()
        restart()
        site = "4 a"
        expect((await list({ ...STALE, episodeNumber: 4 })).episodes).toHaveLength(4)
        restart()
        expect((await list()).stale).toBeUndefined()
    }, 20_000)

    const mapping = { provider: "slow", mediaId: 105333 }
    it.each<[string, () => unknown]>([
        ["a match by hand", () => ask("POST", "onlinestream/manual-mapping", { ...mapping, animeId: "by-hand" })],
        ["Clear cache", () => ask("DELETE", "onlinestream/cache", { mediaId: 105333 })],
        ["the cache bucket", () => ask("DELETE", "filecache/bucket", { bucket: "onlinestream" })],
        ["another version of the extension", () => install("1.0.1")],
        ["other settings", () => ask("POST", "extensions/user-config", { id: "slow", version: 1, values: { greeting: "hallo" } })],
    ])("is invalid after %s", async (_reason, change) => {
        await list()
        restart()
        expect((await list(STALE)).stale).toBe(true)
        await change()
        restart()
        expect((await list(STALE)).stale).toBeUndefined()
        expect(asked("list")).toHaveLength(1)
    }, 20_000)

    it(`keeps the newest ${STORED_LISTS}`, async () => {
        const stored = { stamp: "s", mapping: null, entry: "e", entryAt: 1, episodes: [] }
        const { storeMark } = await import("./episode-store")
        for (let mediaId = 1; mediaId <= STORED_LISTS + 3; mediaId++) {
            await writeStoredEpisodes(environment.database, { provider: "slow", mediaId, dub: false }, stored, mediaId, storeMark())
        }
        const rows = await (await environment.database()).select().from(serverAnswers).where(like(serverAnswers.question, "online-episodes|%"))
        expect(rows).toHaveLength(STORED_LISTS)
        expect(Math.min(...rows.map(row => row.changedAt))).toBe(4)
    })
})

describe("the source", () => {
    it("does not wait for the page's list or the metadata, nor for the provider's list once it is stored", async () => {
        const [, before] = await timed(list().then(() => source(1, PART)))
        await forgetStreamCache()
        restart()
        const page = list()
        const [, first] = await timed(source(1, PART))
        await page
        expect(asked("list")).toHaveLength(1)
        restart()
        const [, again] = await timed(source(1, PART))
        console.info(`[streams] source on opening the page: ${before.toFixed(0)} ms after the list, ${first.toFixed(0)} ms beside it, ${again.toFixed(0)} ms after a restart`)
        expect(first).toBeLessThan(before - 1000)
        expect(again).toBeLessThan(700)
        expect(asked("list")).toHaveLength(0)
    }, 20_000)

    it("asks once more with the list of now when a stored episode is gone", async () => {
        await list()
        restart()
        site = "3 b"
        expect(names(await source(1, PART))).toEqual(["main"])
        expect(asked("server")).toEqual(["server show/a/1 null", "server show/b/1 null"])
        restart()
        await source(1, PART)
        expect(asked("server")).toEqual(["server show/b/1 null"])
    }, 20_000)

    it("takes the list of now when the stored one is old: the site may count differently since", async () => {
        await list()
        restart()
        now += 8 * 86_400_000
        site = "3 a 1"
        await source(1, PART)
        expect(asked("server")).toEqual(["server show/a/2 null"])
    }, 20_000)
})

describe("AniList at its rate limit (429, Retry-After 50)", () => {
    /** The time until the extension hears of the episode */
    const heard = async (episode: number) => {
        const start = performance.now()
        const answer = source(episode, PART)
        while (!asked(`server show/a/${episode} `).length && performance.now() - start < 8000) await new Promise(resolve => setTimeout(resolve, 10))
        const after = performance.now() - start
        await answer
        return after
    }

    it("the next episode reaches the extension without the anime", async () => {
        await list()
        await source(1, PART)
        limited = true
        // nothing of the anime is kept: only the provider's list is
        await (await environment.database()).delete(serverAnswers).where(like(serverAnswers.question, "library-media:%"))
        const before = anilistAsked
        const next = await heard(2)
        restart()
        const restarted = await heard(3)
        console.info(`[streams] AniList at its limit: the next episode is asked after ${next.toFixed(0)} ms, after a restart ${restarted.toFixed(0)} ms (before: over 50 s)`)
        expect(next).toBeLessThan(1000)
        expect(restarted).toBeLessThan(1000)
        expect(anilistAsked).toBe(before)
    }, 20_000)

    it("the list and a search answer from the kept anime", async () => {
        await list()
        await ask("DELETE", "onlinestream/cache", { mediaId: 105333 })
        restart()
        limited = true
        const [answer, took] = await timed(list())
        expect(answer.episodes).toHaveLength(3)
        // the made-up site alone takes 1.9 s, the metadata 1.5 s and once more for the kept anime
        expect(took).toBeLessThan(7000)
        await ask("DELETE", "onlinestream/cache", { mediaId: 105333 })
        restart()
        expect(await heard(1)).toBeLessThan(7000)
    }, 30_000)
})

describe("an episode that airs while AniList is at its limit", () => {
    it("is found: the kept anime counts it as out, and the provider is asked anew", async () => {
        airing = { episodes: 12, status: "RELEASING", nextAiringEpisode: { episode: 4, airingAt: Math.floor(now / 1000) + 60 } }
        expect((await list()).episodes).toHaveLength(3)
        limited = true
        now += 120_000
        site = "4 a"
        expect(names(await source(4, PART))).toEqual(["main"])
        expect((await list()).episodes).toHaveLength(4)
        expect(asked("list")).toHaveLength(2)
    }, 20_000)
})

describe("the sandbox ahead of the first request", () => {
    it("opens after the start for the provider watched with last, not when that is long ago or never was", async () => {
        const warm = () => ask("POST", "onlinestream/episode-list", { warm: true })
        await warm()
        expect(opened).toBe(0)
        await list()
        restart()
        opened = 0
        await warm()
        expect(opened).toBe(1)
        expect(calls).toEqual([])
        await source(1, PART)
        expect(opened).toBe(1)
        restart()
        now += 30 * 24 * 60 * 60_000
        await warm()
        expect(opened).toBe(1)
    }, 20_000)
})
