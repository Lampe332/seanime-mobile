import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { episodeMetadata } from "../database/schema"
import type { CoreEnvironment } from "../registry"

import { TRACKER_SECRETS } from "./config"
import {
    MDBLIST_KEY_INVALID,
    MDBLIST_RATINGS_FRESH_MS,
    mdblistKeyStatus,
    mdblistListItems,
    mdblistLists,
    mdblistRatings,
    saveMdblistKey,
} from "./mdblist"
import { trackerStatus } from "./store"

/* MDBList against a fetch double with invented answers (no request reaches MDBList), on a real SQLite. */

type Call = { url: URL, method: string, headers: Record<string, string> }
type Reply = { status: number, body?: unknown } | "offline"

const KEY = "invented-mdblist-key-0042"
const USER = { api_requests: 1000, api_requests_count: 12, user_id: 7, patron_status: "free" }
const RATINGS = {
    title: "Frieren",
    ratings: [
        { source: "imdb", value: 8.9, score: 89, votes: 41000, url: "https://www.imdb.com/title/tt22248376/" },
        { source: "tomatoes", value: 100, score: 100, votes: 20 },
        { source: "metacritic", value: null, score: null },
        { source: "letterboxd", value: 4.5, score: 90 },
    ],
}

let clock = 1_000_000
let database: Promise<CoreDatabase> | null = null
const secrets = new Map<string, string>()
let calls: Call[] = []
let replies: Reply[] = []
let logs: string[] = []

const environment = {
    fetch: async (url: string, init: { method?: string, headers?: Record<string, string> }) => {
        // ani.zip and the other sources are not asked here: no answer
        if (!url.startsWith("https://api.mdblist.com/")) return { status: 404, headers: { get: () => null }, text: async () => "" }
        calls.push({ url: new URL(url), method: init.method ?? "GET", headers: init.headers ?? {} })
        const reply = replies.shift() ?? { status: 200, body: {} }
        if (reply === "offline") throw new Error(`network down for ${url}`)
        return { status: reply.status, headers: { get: () => null }, text: async () => JSON.stringify(reply.body ?? {}) }
    },
    secret: async (name: string) => secrets.get(name) ?? null,
    keepSecret: async (name: string, value: string | null) => {
        if (value === null) secrets.delete(name)
        else secrets.set(name, value)
    },
    appBuild: () => "3.1.0 (42)",
    database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => clock),
    now: () => clock,
} as unknown as CoreEnvironment

async function keepMetadata(anilistId: number, mappings: Record<string, unknown>) {
    const kept = await environment.database()
    await kept.insert(episodeMetadata).values({ anilistId, content: { mappings, episodes: {} }, fetchedAt: clock })
}

function noKeyLeaked(...texts: string[]) {
    for (const text of [...logs, ...texts]) expect(text).not.toContain(KEY)
}

describe("mdblist", () => {
    beforeEach(() => {
        forgetDatabases()
        database = null
        secrets.clear()
        calls = []
        replies = []
        logs = []
        clock = 1_000_000
        vi.spyOn(console, "log").mockImplementation((...parts: unknown[]) => {
            logs.push(parts.map(String).join(" "))
        })
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    it("checks the key with /user and keeps it as a plain text; the key only in the query", async () => {
        replies = [{ status: 200, body: USER }]
        const status = await saveMdblistKey({ key: ` ${KEY} ` }, environment)
        expect(status).toEqual({ hasKey: true, valid: true, limits: { requests: 1000, used: 12 } })
        expect(calls).toHaveLength(1)
        expect(calls[0].url.origin + calls[0].url.pathname).toBe("https://api.mdblist.com/user")
        expect(calls[0].url.searchParams.get("apikey")).toBe(KEY)
        expect(JSON.stringify(calls[0].headers)).not.toContain(KEY)
        expect(secrets.get(TRACKER_SECRETS.mdblist)).toBe(KEY)
        expect((await trackerStatus("mdblist", environment)).connected).toBe(true)
        expect(JSON.stringify(status)).not.toContain(KEY)
        noKeyLeaked()
    })

    it("answers Key ungültig for 401 and 403 and keeps nothing", async () => {
        for (const code of [401, 403]) {
            replies = [{ status: code, body: { error: `Invalid API key ${KEY}` } }]
            const failure = await saveMdblistKey({ key: KEY }, environment).catch((error: Error & { status?: number }) => error)
            expect(failure).toBeInstanceOf(Error)
            expect((failure as Error).message).toBe(MDBLIST_KEY_INVALID)
            noKeyLeaked((failure as Error).message, String((failure as Error).stack))
        }
        expect(secrets.has(TRACKER_SECRETS.mdblist)).toBe(false)
        replies = ["offline"]
        const offline = await saveMdblistKey({ key: KEY }, environment).catch((error: Error) => error)
        expect((offline as Error).message).toBe("MDBList could not be reached")
        noKeyLeaked((offline as Error).message)
        await expect(saveMdblistKey({ key: "  " }, environment)).rejects.toThrow("key must be a text")
    })

    it("reports the allowance of a kept key, and nothing without one", async () => {
        expect(await mdblistKeyStatus(environment)).toEqual({ hasKey: false, valid: null, limits: null })
        expect(calls).toHaveLength(0)
        secrets.set(TRACKER_SECRETS.mdblist, KEY)
        replies = [{ status: 200, body: { ...USER, api_requests_count: 40 } }]
        expect(await mdblistKeyStatus(environment)).toEqual({ hasKey: true, valid: true, limits: { requests: 1000, used: 40 } })
        replies = [{ status: 403, body: {} }]
        expect((await mdblistKeyStatus(environment)).valid).toBe(false)
        noKeyLeaked()
    })

    it("asks nothing without a key or without an IMDb number", async () => {
        await keepMetadata(154587, { imdbId: "tt22248376", type: "TV" })
        expect(await mdblistRatings(154587, environment)).toEqual({ ratings: [] })
        expect(await mdblistLists(environment)).toEqual({ lists: null })
        secrets.set(TRACKER_SECRETS.mdblist, KEY)
        await keepMetadata(99, { anilistId: 99 })
        expect(await mdblistRatings(99, environment)).toEqual({ ratings: [] })
        expect(await mdblistRatings("x", environment)).toEqual({ ratings: [] })
        expect(calls).toHaveLength(0)
    })

    it("reads the ratings by IMDb and keeps them 7 days", async () => {
        secrets.set(TRACKER_SECRETS.mdblist, KEY)
        await keepMetadata(154587, { imdbId: "tt22248376", type: "TV" })
        replies = [{ status: 200, body: RATINGS }]
        const first = await mdblistRatings(154587, environment)
        expect(first.ratings.map(rating => rating.source)).toEqual(["imdb", "tomatoes", "letterboxd"])
        expect(first.ratings[0]).toEqual({ source: "imdb", value: 8.9, votes: 41000, url: "https://www.imdb.com/title/tt22248376/" })
        expect(calls[0].url.pathname).toBe("/imdb/show/tt22248376")
        clock += MDBLIST_RATINGS_FRESH_MS - 1
        expect(await mdblistRatings(154587, environment)).toEqual(first)
        expect(calls).toHaveLength(1)
        clock += 2
        replies = [{ status: 200, body: { ratings: [{ source: "imdb", value: 9.0 }] } }]
        expect((await mdblistRatings(154587, environment)).ratings[0].value).toBe(9)
        expect(calls).toHaveLength(2)
        noKeyLeaked()
    })

    it("asks for a movie as a movie", async () => {
        secrets.set(TRACKER_SECRETS.mdblist, KEY)
        await keepMetadata(21519, { imdbId: "tt5311514", type: "MOVIE" })
        replies = [{ status: 200, body: RATINGS }]
        await mdblistRatings(21519, environment)
        expect(calls[0].url.pathname).toBe("/imdb/movie/tt5311514")
    })

    it("stays silent on failures and keeps the last ratings", async () => {
        secrets.set(TRACKER_SECRETS.mdblist, KEY)
        await keepMetadata(154587, { imdbId: "tt22248376", type: "TV" })
        replies = ["offline"]
        expect(await mdblistRatings(154587, environment)).toEqual({ ratings: [] })
        replies = [{ status: 200, body: RATINGS }]
        await mdblistRatings(154587, environment)
        clock += MDBLIST_RATINGS_FRESH_MS + 1
        replies = [{ status: 429, body: {} }]
        expect((await mdblistRatings(154587, environment)).ratings).toHaveLength(3)
        replies = [{ status: 500, body: {} }]
        expect(await mdblistLists(environment)).toEqual({ lists: null })
        expect(logs.some(line => line.includes("unreachable"))).toBe(true)
        noKeyLeaked()
    })

    it("reads the user's lists and the titles of one list", async () => {
        secrets.set(TRACKER_SECRETS.mdblist, KEY)
        replies = [{ status: 200, body: [{ id: 5, name: "Seasonal", slug: "seasonal", mediatype: "show", items: 2, likes: 0 }, { name: "no id" }] }]
        expect(await mdblistLists(environment)).toEqual({ lists: [{ id: 5, name: "Seasonal", slug: "seasonal", mediatype: "show", items: 2 }] })
        expect(calls[0].url.pathname).toBe("/lists/user")
        expect(await mdblistLists(environment)).toEqual({ lists: [{ id: 5, name: "Seasonal", slug: "seasonal", mediatype: "show", items: 2 }] })
        expect(calls).toHaveLength(1)
        replies = [{ status: 200, body: {
            movies: [{ id: 2, rank: 2, title: "Suzume", imdb_id: "tt16428256", mediatype: "movie", release_year: 2022 }],
            shows: [{ id: 1, rank: 1, title: "Frieren", imdb_id: "tt22248376", mediatype: "show", release_year: 2023 }],
        } }]
        const items = await mdblistListItems("5", environment)
        expect(items.items?.map(item => item.title)).toEqual(["Frieren", "Suzume"])
        expect(calls[1].url.pathname).toBe("/lists/5/items")
        await expect(mdblistListItems("abc", environment)).rejects.toThrow("Unknown list")
        noKeyLeaked()
    })
})
