import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import type { ExtensionPlace } from "../extensions/manage/installed"
import { closeExtensionSandboxes } from "../extensions/manage/manage"
import { nodeSandboxEngine } from "../extensions/sandbox/node-engine"
import { type CoreEnvironment, matchCoreRoute } from "../registry"
import { PENDING_JOIN_MS, PREFERRED_WAIT_MS, forgetStreamCache, shortenedStreamAnswers } from "./onlinestream"

/*
 * Two made-up providers. "servers" has a slow and a quick server by name and knows nothing of `partial`; "steps" answers
 * for all of its servers at once, first in part. Both wait by asking wait.example, which answers after the given time.
 */
const head = (servers: string) => `
class Provider {
    getSettings() { return { episodeServers: ${servers}, supportsDub: false } }
    async search(opts) {
        return [{ id: "show", title: opts.media.englishTitle, url: "https://site.example/show", subOrDub: "sub" }]
    }
    async findEpisodes(id) {
        return [1, 2, 3].map(number => ({ id: id + "/" + number, number, url: "https://site.example/" + number }))
    }`
const SERVERS = `${head(`["slow", "quick"]`)}
    async findEpisodeServer(episode, server) {
        console.log("server " + server)
        await fetch("https://wait.example/" + (server === "slow" ? (episode.number === 1 ? 2500 : 300) : 50))
        return { server, headers: {}, videoSources: [{ url: "https://cdn.example/" + server, type: "m3u8", quality: "auto", subtitles: [] }] }
    }
}`
const STEPS = `${head("[]")}
    async findEpisodeServer(episode, server) {
        console.log("server " + (episode.acceptsPartial ? "partial" : "-") + (episode.complete ? " complete" : "") + (episode.prefer?.quality ? " " + episode.prefer.quality : ""))
        const source = (name, language, address) => ({ server: name, headers: {}, videoSources: [
            { url: "https://cdn.example/" + (address || name), type: "m3u8", quality: "1080p", subtitles: [], audioLanguages: [language] }] })
        if (!episode.complete) return [{ ...source("two", "ja"), partial: true }]
        await fetch("https://wait.example/300")
        if (episode.number === 2) throw new Error("the rest is down")
        return [source("one", "de"), source("two", "ja", "two-again"), source("three", "en")]
    }
}`
/** Its first answer takes 50 ms, the rest 3 s */
const LONG = `${head("[]")}
    async findEpisodeServer(episode) {
        console.log("server " + episode.number + (episode.complete ? " complete" : ""))
        await fetch("https://wait.example/" + (episode.complete ? 3000 : 50))
        return [{ server: "one", headers: {}, partial: !episode.complete, videoSources: [
            { url: "https://cdn.example/" + episode.number, type: "m3u8", quality: "1080p", subtitles: [] }] }]
    }
}`

let place: ExtensionPlace
let environment: CoreEnvironment
let calls: string[]
let now: number

beforeEach(() => {
    forgetDatabases()
    forgetStreamCache()
    calls = []
    now = 1_000_000
    const files = new Map(Object.entries({ servers: SERVERS, steps: STEPS, long: LONG }).map(([id, payload]) => [`${id}.json`, JSON.stringify({
        id, name: id, version: "1.0.0", manifestURI: `https://ext.example/${id}.json`, language: "javascript",
        type: "onlinestream-provider", description: "", author: "tester", icon: "", website: "", readme: "", lang: "en", payload,
    })]))
    place = {
        folder: {
            names: async () => [...files.keys()],
            read: async name => files.get(name) ?? null,
            write: async (name, text) => void files.set(name, text),
            remove: async name => void files.delete(name),
            stamp: async name => (files.has(name) ? "1" : null),
        },
        serverCache: async () => null,
        serverCacheStamp: async () => null,
        writeServerCache: async () => undefined,
        customSourceNumbers: async () => ({}),
        serverMappings: async () => [],
        engine: async () => nodeSandboxEngine,
        fetch: async url => {
            await new Promise(resolve => setTimeout(resolve, Number(url.split("/").pop())))
            return { status: 200, statusText: "OK", url, redirected: false, headers: new Headers(), text: async () => "" }
        },
        log: (_id, _level, text) => void calls.push(text),
    }
    let database: Promise<CoreDatabase> | null = null
    environment = {
        fetch: async () => ({ status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ data: { Media: {
            id: 105333, title: { romaji: "Dr. STONE", english: "Dr. STONE" }, synonyms: [], episodes: 3, format: "TV", status: "FINISHED", startDate: { year: 2019 },
        } } }) }),
        secret: async () => "token",
        database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => now),
        now: () => now,
        pause: async () => undefined,
        extensions: async () => place,
    }
})
afterEach(() => closeExtensionSandboxes(place))

type Answer = { partial?: boolean, videoSources: { server: string, url: string }[], servers: { server: string }[] }

function source(provider: string, episodeNumber: number, more: object = {}): Promise<Answer> {
    const match = matchCoreRoute("POST", "/api/v1/onlinestream/episode-source")!
    return match.route.answer({ path: match.path, query: null, body: { mediaId: 105333, dubbed: false, provider, episodeNumber, ...more } }, environment) as Promise<Answer>
}
const urls = (answer: Answer) => answer.videoSources.map(item => item.url.replace("https://cdn.example/", ""))
const asked = (start: string) => calls.filter(call => call.startsWith(start))
async function timed<T>(work: Promise<T>): Promise<[T, number]> {
    const start = performance.now()
    return [await work, performance.now() - start]
}
const PART = { acceptsPartial: true }

describe("servers on their own", () => {
    it("a slow server no longer holds back the quick one (time to the first source, before and after)", async () => {
        const [whole, before] = await timed(source("servers", 1))
        forgetStreamCache()
        const [first, after] = await timed(source("servers", 1, PART))
        console.info(`[streams] first source with a 2.5 s server: ${before.toFixed(0)} ms before, ${after.toFixed(0)} ms after`)
        expect(urls(whole)).toEqual(["slow", "quick"])
        expect(whole.partial).toBeUndefined()
        expect(urls(first)).toEqual(["quick"])
        expect(first.partial).toBe(true)
        expect(before).toBeGreaterThan(2400)
        expect(after).toBeLessThan(1000)
    })

    it("the rest comes from the same work, in the settings' order", async () => {
        await source("servers", 2, PART)
        const rest = await source("servers", 2)
        expect(urls(rest)).toEqual(["slow", "quick"])
        expect(rest.partial).toBeUndefined()
        expect(asked("server")).toEqual(["server slow", "server quick"])
        expect(urls(await source("servers", 2, PART))).toEqual(["slow", "quick"])
        expect(asked("server")).toHaveLength(2)
    })

    it("waits for the server chosen before, longer than for a quality, and not for one this provider does not have", async () => {
        const [other, atOnce] = await timed(source("servers", 2, { ...PART, prefer: { server: "elsewhere" } }))
        expect(urls(other)).toEqual(["quick"])
        expect(atOnce).toBeLessThan(1000)
        expect(urls(await source("servers", 3, { ...PART, prefer: { server: "slow" } }))).toEqual(["slow", "quick"])
        const [far, waited] = await timed(source("servers", 1, { ...PART, prefer: { server: "slow" } }))
        expect(urls(far)).toEqual(["slow", "quick"])
        expect(waited).toBeGreaterThan(PREFERRED_WAIT_MS + 500)
    })
})

describe("an extension that answers in part", () => {
    it("is asked once more for the rest; the source handed out first stays in it", async () => {
        const first = await source("steps", 1, PART)
        expect(first).toMatchObject({ partial: true, servers: [{ server: "two" }] })
        const [again, rest] = await Promise.all([source("steps", 1, PART), source("steps", 1)])
        expect(again.partial).toBe(true)
        expect(rest.partial).toBeUndefined()
        expect(urls(rest)).toEqual(["one", "two", "three"])
        expect(asked("server")).toEqual(["server partial", "server partial complete"])
    })

    it("gives a request that does not take a part the whole answer", async () => {
        const whole = await source("steps", 1)
        expect(whole.partial).toBeUndefined()
        expect(urls(whole)).toEqual(["one", "two", "three"])
    })

    it("waits shortly for the language chosen before", async () => {
        expect(urls(await source("steps", 1, { ...PART, prefer: { audio: ["de"] } }))).toEqual(["one", "two", "three"])
        expect(urls(await source("steps", 3, { ...PART, prefer: { audio: ["ja"] } }))).toEqual(["two"])
    })

    it("starts in this anime's language although the server kept for all anime is another language", async () => {
        const [first, atOnce] = await timed(source("steps", 3, { ...PART, prefer: { server: "German", audio: ["ja"] } }))
        expect(urls(first)).toEqual(["two"])
        expect(atOnce).toBeLessThan(1000)
    })

    it("keeps the part when the rest fails, for a minute", async () => {
        expect((await source("steps", 2, PART)).partial).toBe(true)
        const rest = await source("steps", 2)
        expect(rest.partial).toBeUndefined()
        expect(urls(rest)).toEqual(["two"])
        now += 59_000
        await source("steps", 2)
        expect(asked("server")).toHaveLength(2)
        now += 2_000
        await source("steps", 2)
        expect(asked("server")).toHaveLength(4)
    })
})

describe("asked for ahead", () => {
    it("the tap joins the running work, however old, and gets what is there", async () => {
        const ahead = source("servers", 1, { ahead: true })
        await new Promise(resolve => setTimeout(resolve, 400))
        now += PENDING_JOIN_MS + 1
        const [first, waited] = await timed(source("servers", 1, PART))
        expect(urls(first)).toEqual(["quick"])
        expect(waited).toBeLessThan(200)
        expect(urls(await ahead)).toEqual(["slow", "quick"])
        expect(asked("server")).toHaveLength(2)
    })

    it("an answer that is there is given at once", async () => {
        await source("steps", 1, { ahead: true })
        const [answer, waited] = await timed(source("steps", 1, PART))
        expect(answer.partial).toBeUndefined()
        expect(waited).toBeLessThan(100)
        expect(asked("server")).toHaveLength(2)
    })
})

describe("another episode than the one still being looked up", () => {
    const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

    it("does not wait for the rest of the one before", async () => {
        await source("long", 1, PART)
        const rest = source("long", 1)
        await pause(50)
        const [answer, waited] = await timed(source("long", 2, PART))
        console.info(`[streams] another episode beside a 3 s rest: ${waited.toFixed(0)} ms`)
        expect(urls(answer)).toEqual(["2"])
        expect(waited).toBeLessThan(300)
        expect((await rest).partial).toBeUndefined()
        expect(asked("server 1")).toEqual(["server 1", "server 1 complete"])
    })

    it("does not wait for the one looked up ahead, which is finished", async () => {
        await source("long", 1, PART)
        const ahead = source("long", 2, { ahead: true })
        await pause(200)
        expect(asked("server 2")).toEqual(["server 2", "server 2 complete"])
        const [answer, waited] = await timed(source("long", 3, PART))
        expect(urls(answer)).toEqual(["3"])
        expect(waited).toBeLessThan(300)
        expect(urls(await ahead)).toEqual(["2"])
    })

    it("does not wait for a slow server once the one before has something to play", async () => {
        await source("servers", 1, PART)
        const [answer, waited] = await timed(source("servers", 2, PART))
        expect(urls(answer)).toEqual(["quick"])
        expect(waited).toBeLessThan(300)
    })

    it("drops one asked for ahead that has not begun; asked for later it is looked up anew", async () => {
        const ahead = source("long", 2, { ahead: true }).then(() => "answered", () => "dropped")
        const tap = source("long", 3, PART)
        expect(await ahead).toBe("dropped")
        expect(urls(await tap)).toEqual(["3"])
        expect(asked("server 2")).toEqual([])
        expect(urls(await source("long", 2, PART))).toEqual(["2"])
    })

    it("the rest of the playing episode does not drop the next one", async () => {
        await source("long", 1, PART)
        const ahead = source("long", 2, { ahead: true })
        const rest = source("long", 1)
        expect(urls(await ahead)).toEqual(["2"])
        await rest
    })
})

it("an answer whose rest failed goes with its time, and with the cache", async () => {
    await source("steps", 2)
    expect(shortenedStreamAnswers()).toBe(1)
    now += 3_600_000
    await source("servers", 3)
    expect(shortenedStreamAnswers()).toBe(0)
    await source("steps", 2)
    await forgetStreamCache(105333)
    expect(shortenedStreamAnswers()).toBe(0)
})

describe("the source of a download", () => {
    const SAVES = { saves: true, prefer: { server: "quick" } }

    it("is asked of the wanted server alone, and of all on a new try", async () => {
        expect(urls(await source("servers", 2, SAVES))).toEqual(["quick"])
        expect(asked("server")).toEqual(["server quick"])
        expect(urls(await source("servers", 2, { ...SAVES, refresh: true }))).toEqual(["slow", "quick"])
    })

    it("is what the player has found, when it has", async () => {
        await source("servers", 2)
        expect(urls(await source("servers", 2, SAVES))).toEqual(["slow", "quick"])
        expect(asked("server")).toHaveLength(2)
    })

    it("is asked for anew when the player has found other heights only, with the wanted one", async () => {
        await source("steps", 2)
        calls.length = 0
        const wish = (quality: string) => source("steps", 2, { saves: true, prefer: { server: "two", quality } })
        await wish("1080p")
        expect(asked("server")).toEqual([])
        await wish("480p")
        expect(asked("server")[0]).toBe("server - 480p")
    })

    it("is what was found for another height, when the wanted one was among it: its size was shown from there", async () => {
        const wish = (quality: string) => source("steps", 2, { saves: true, prefer: { server: "two", quality } })
        const shown = await wish("480p")
        calls.length = 0
        await source("steps", 2)
        calls.length = 0
        expect(urls(await wish("1080p"))).toEqual(urls(shown))
        expect(asked("server")).toEqual([])
    })

    it("does not take away what the player asks for", async () => {
        await source("servers", 2, SAVES)
        expect(urls(await source("servers", 2))).toEqual(["slow", "quick"])
    })

    it("names the download to the extension, which then gives no part of its answer", async () => {
        await source("steps", 1, { saves: true, prefer: { server: "one" } })
        expect(asked("server")[0]).toBe("server -")
    })
})
