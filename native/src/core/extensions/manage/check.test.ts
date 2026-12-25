// geschrieben nach: manage.test.ts (die kleinen Erweiterungen, das Dateilager, die Umgebung) und Seanime_Source_Checker_Plan.md §5; alle Titel sind erfunden

import { beforeEach, describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../../test/expo-sqlite"
import type { HttpFetch } from "@/core/anilist/client"
import { type CoreDatabase, openCoreDatabase } from "@/core/database/database"
import { onCoreEvent } from "@/core/events"
import { nodeSandboxEngine } from "../sandbox/node-engine"
import { SandboxError } from "../sandbox/sandbox"
import { type CheckMedia, MANIFEST_MS, SANDBOX_MS, TOTAL_MS, checkExtension } from "./check"
import type { ExtensionPlace } from "./installed"
import { ExtensionLoader } from "./loader"
import { type ManageEnvironment, closeExtensionSandboxes, openExtensionSandboxes } from "./manage"

// ---- small extensions, written after the contract files ----

/** Finds an entry for the titles in `MATCHES` only; its episodes are what `EPISODES` says */
function streamCode(matches: string[], episodes: string) {
    return `class Provider {
    getSettings() { return { episodeServers: ["alpha"], supportsDub: false } }
    async search(opts) {
        if (!${JSON.stringify(matches)}.includes(opts.query)) return []
        return [{ id: "one", title: opts.query, url: "https://stream.example/one", subOrDub: "sub" }]
    }
    async findEpisodes(id) { ${episodes} }
}`
}

const TWO_EPISODES = `return [{ id: id + "-1", number: 1, url: "u1" }, { id: id + "-2", number: 2, url: "u2" }]`

const MANGA_JS = `class Provider {
    getSettings() { return { supportsMultiScanlator: false, supportsMultiLanguage: false } }
    async search(opts) { return [{ id: "m1", title: opts.query, synonyms: [], year: 2019, image: "" }] }
    async findChapters(id) { return [{ id: "c1", url: "u", title: "One", chapter: "1", index: 0 }] }
    async findChapterPages(id) { return [] }
}`

const TORRENT_JS = `class Provider {
    getSettings() { return { canSmartSearch: false, smartSearchFilters: [], supportsAdult: false, type: "main" } }
    async search(opts) { return [{ name: opts.query + " [1080p]", link: "l1", infoHash: "a" }, { name: opts.query + " [720p]", link: "l2", infoHash: "b" }] }
    async smartSearch(opts) { return this.search(opts) }
    async getTorrentInfoHash(torrent) { return torrent.infoHash }
    async getTorrentMagnetLink(torrent) { return "magnet:?xt=urn:btih:" + torrent.infoHash }
    async getLatest() { return [] }
}`

const THROWS_JS = `class Provider {
    getSettings() { return { episodeServers: [], supportsDub: false } }
    async search(opts) { throw new Error("the site is down\\nsecond line") }
    async findEpisodes(id) { return [] }
}`

const LOOP_JS = `class Provider {
    getSettings() { return { episodeServers: [], supportsDub: false } }
    async search(opts) { while (true) {} }
    async findEpisodes(id) { return [] }
}`

const HANGS_JS = `class Provider {
    getSettings() { return { episodeServers: [], supportsDub: false } }
    search(opts) { return new Promise(() => {}) }
    async findEpisodes(id) { return [] }
}`

const MEDIA: CheckMedia[] = [
    { id: 1, title: { romaji: "Test Show", english: "Test Show English" }, startDate: { year: 2011 }, format: "TV", episodes: 12, isAdult: false, status: "FINISHED" },
    { id: 2, title: { romaji: "Second Test Show", english: null }, startDate: { year: 2015 }, format: "TV", episodes: 24, isAdult: false, status: "FINISHED" },
    { id: 3, title: { romaji: "Third Test Show", english: null }, startDate: { year: 2018 }, format: "TV", episodes: 25, isAdult: false, status: "FINISHED" },
]

function manifest(id: string, type: string, payload: string, more: Record<string, unknown> = {}) {
    return { id, name: `Test ${id}`, version: "1.0.0", manifestURI: `https://ext.example/${id}/manifest.json`, language: "javascript", type, description: "", author: "tester", icon: "", website: "", readme: "", lang: "en", payload, ...more }
}

const NEEDS_CONFIG = { version: 1, requiresConfig: true, fields: [{ type: "text", name: "token", label: "Token", default: "" }] }

function folderOf(files: Map<string, string>) {
    return {
        names: async () => [...files.keys()],
        read: async (name: string) => files.get(name) ?? null,
        write: async (name: string, text: string) => void files.set(name, text),
        remove: async (name: string) => void files.delete(name),
        stamp: async (name: string) => (files.has(name) ? String(files.get(name)!.length) : null),
    }
}

/** No network in these tests: every address answers from this table */
let web: Record<string, string>
let manifestFetches: string[]
/** an address that never answers */
let hanging: Set<string>

const httpFetch: HttpFetch = async url => {
    manifestFetches.push(url)
    if (hanging.has(url)) return new Promise(() => undefined)
    if (!Object.hasOwn(web, url)) throw new TypeError("Network request failed")
    return { status: 200, headers: { get: () => null }, text: async () => web[url] }
}

let files: Map<string, string>
let place: ExtensionPlace
let database: Promise<CoreDatabase> | null
let heard: string[]
let stopHearing: () => void

function serve(m: ReturnType<typeof manifest>) {
    web[m.manifestURI] = JSON.stringify(m)
    return m.manifestURI
}

beforeEach(async () => {
    if (place) await closeExtensionSandboxes(place)
    stopHearing?.()
    forgetDatabases()
    web = {}
    manifestFetches = []
    hanging = new Set()
    files = new Map([["installed.json", JSON.stringify(manifest("installed", "anime-torrent-provider", TORRENT_JS))]])
    place = {
        folder: folderOf(files),
        serverCache: async () => null,
        serverCacheStamp: async () => null,
        writeServerCache: async () => undefined,
        customSourceNumbers: async () => ({}),
        engine: async () => nodeSandboxEngine,
        fetch: async url => {
            throw new TypeError(`no network in tests: ${url}`)
        },
    }
    database = null
    heard = []
    stopHearing = onCoreEvent(event => heard.push(event.type))
})

function environment(): ManageEnvironment {
    return { place, database: () => (database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => 1000)), fetch: httpFetch, now: () => 1000 }
}

/** The check, and what it must not leave behind */
async function check(uri: string, media: CheckMedia[] = MEDIA, limits = {}) {
    const before = JSON.stringify([...files])
    const answer = await checkExtension(environment(), { manifestUri: uri, media }, limits)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(JSON.stringify([...files]), "the extension folder").toBe(before)
    expect(heard, "events").not.toContain("extensions-reloaded")
    expect(openExtensionSandboxes(place), "open sandboxes").toBe(0)
    return answer
}

// ---- the check ----

describe("what the check says", () => {
    it("works: an entry with episodes", async () => {
        const answer = await check(serve(manifest("stream", "onlinestream-provider", streamCode(["Test Show"], TWO_EPISODES))))
        expect(answer).toMatchObject({ outcome: "works", query: "Test Show", found: "Test Show", count: 2 })
        expect(answer.ms).toBeGreaterThanOrEqual(0)
    })

    it("says no results when no title finds anything", async () => {
        expect(await check(serve(manifest("empty", "onlinestream-provider", streamCode([], TWO_EPISODES))))).toMatchObject({ outcome: "no-results" })
    })

    it("asks the titles in order and stops at the first that finds something", async () => {
        const second = serve(manifest("second", "onlinestream-provider", streamCode(["Test Show English"], TWO_EPISODES)))
        expect(await check(second)).toMatchObject({ outcome: "works", query: "Test Show English" })
        const last = serve(manifest("last", "onlinestream-provider", streamCode(["Third Test Show"], TWO_EPISODES)))
        expect(await check(last)).toMatchObject({ outcome: "works", query: "Third Test Show" })
    })

    it("is partial when the entry is found but the episodes are empty or fail", async () => {
        expect(await check(serve(manifest("noeps", "onlinestream-provider", streamCode(["Test Show"], "return []"))))).toMatchObject({ outcome: "partial", found: "Test Show", count: 0 })
        expect(await check(serve(manifest("eperr", "onlinestream-provider", streamCode(["Test Show"], `throw new Error("no episodes")`))))).toMatchObject({ outcome: "partial" })
    })

    it("works for a manga source and for a torrent source", async () => {
        expect(await check(serve(manifest("reader", "manga-provider", MANGA_JS)))).toMatchObject({ outcome: "works", query: "Test Show", count: 1 })
        expect(await check(serve(manifest("tracker", "anime-torrent-provider", TORRENT_JS)))).toMatchObject({ outcome: "works", query: "Test Show", count: 2 })
    })

    it("fails with the first line of the error when the search throws", async () => {
        const answer = await check(serve(manifest("down", "onlinestream-provider", THROWS_JS)))
        expect(answer.outcome).toBe("failed")
        expect(answer.detail).toContain("the site is down")
        expect(answer.detail).not.toContain("second line")
    })

    it("fails for a manifest that cannot be read and for a bad request", async () => {
        expect(await check("https://ext.example/none/manifest.json")).toMatchObject({ outcome: "failed" })
        expect((await checkExtension(environment(), { manifestUri: "ftp://x", media: MEDIA })).outcome).toBe("failed")
        expect((await checkExtension(environment(), { manifestUri: "https://ext.example/a.json", media: [] })).outcome).toBe("failed")
        expect((await checkExtension(environment(), { manifestUri: "https://ext.example/a.json", media: [...MEDIA, ...MEDIA] })).outcome).toBe("failed")
        expect(manifestFetches.filter(url => url.includes("a.json"))).toEqual([])
    })

    it("says timeout for a search that never ends, by the sandbox's limit and by the total limit", async () => {
        expect(await check(serve(manifest("loop", "onlinestream-provider", LOOP_JS)), MEDIA, { sandboxMs: 300, totalMs: 5000 })).toMatchObject({ outcome: "timeout" })
        expect(await check(serve(manifest("hang", "onlinestream-provider", HANGS_JS)), MEDIA, { sandboxMs: 5000, totalMs: 300 })).toMatchObject({ outcome: "timeout" })
    })

    it("needs the user's settings first, and never opens a sandbox for it", async () => {
        const uri = serve(manifest("needy", "onlinestream-provider", streamCode(["Test Show"], TWO_EPISODES), { userConfig: NEEDS_CONFIG }))
        expect(await check(uri)).toMatchObject({ outcome: "needs-setup" })
    })

    it("does not check plugins and custom sources", async () => {
        expect(await check(serve(manifest("tool", "plugin", "/// plugin", { plugin: { version: "1" } })))).toMatchObject({ outcome: "not-checkable" })
        expect(await check(serve(manifest("own", "custom-source", "class Provider {}")))).toMatchObject({ outcome: "not-checkable" })
    })

    it("downloads the manifest once for two checks at the same time", async () => {
        const uri = serve(manifest("twice", "onlinestream-provider", streamCode(["Test Show"], TWO_EPISODES)))
        const [one, two] = await Promise.all([checkExtension(environment(), { manifestUri: uri, media: MEDIA }), checkExtension(environment(), { manifestUri: uri, media: MEDIA })])
        expect(one).toBe(two)
        expect(manifestFetches.filter(url => url === uri)).toHaveLength(1)
        // after the answer a new check asks again
        await checkExtension(environment(), { manifestUri: uri, media: MEDIA })
        expect(manifestFetches.filter(url => url === uri)).toHaveLength(2)
    })

    it("gives up on a manifest that does not arrive", async () => {
        const uri = "https://ext.example/slow/manifest.json"
        hanging.add(uri)
        expect(await check(uri, MEDIA, { manifestMs: 150 })).toMatchObject({ outcome: "timeout" })
    })

    it("has the limits it names", () => {
        expect([MANIFEST_MS, SANDBOX_MS, TOTAL_MS]).toEqual([15_000, 20_000, 40_000])
    })
})

describe("the loader's own limits", () => {
    const loaderOf = () => new ExtensionLoader(place, async () => ({ memoryMb: 64, idleSeconds: 120 }))
    const looping = manifest("spin", "onlinestream-provider", LOOP_JS)

    it("uses the time limit it is given for the sandbox it opens", async () => {
        const loader = loaderOf()
        const started = Date.now()
        const error = await loader.use(looping as never, {}, sandbox => sandbox.call("__extension.search", {}), { timeMs: 200 }).catch(failure => failure)
        expect(error).toBeInstanceOf(SandboxError)
        expect((error as SandboxError).kind).toBe("time")
        expect(Date.now() - started).toBeLessThan(5000)
        await loader.closeAll()
    })

    it("behaves as before without limits", async () => {
        const loader = loaderOf()
        const fine = manifest("fine", "onlinestream-provider", streamCode(["Test Show"], TWO_EPISODES))
        expect(await loader.call(fine as never, {}, "findEpisodes", "x")).toHaveLength(2)
        expect(loader.openCount).toBe(1)
        await loader.closeAll()
        expect(loader.openCount).toBe(0)
    })
})
