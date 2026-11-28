// geschrieben nach: öffentliche Doku von introdb.app (GET api.introdb.app/segments?imdb_id=&season=&episode=, Felder
// intro/recap/outro/post_credits je null oder {start_sec, end_sec, start_ms, end_ms, …}), Muster core/library/library.test.ts
import { beforeEach, describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import type { HttpFetch } from "../anilist/client"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { METADATA_URL } from "../library/metadata"
import { type CoreEnvironment, matchCoreRoute } from "../registry"
import { TMDB_TOKEN_SECRET, TMDB_URL } from "../tmdb/client"
import { TVMAZE_URL } from "../tvmaze/client"
import { INTRODB_URL, introDbSegments } from "./introdb"

/* Titles, numbers and times are made up. */

type Json = Record<string, unknown>

const MEDIA_ID = 4242
const TVMAZE_ID = 777
const DAY = 24 * 60 * 60 * 1000

const aniZip = (imdbId: unknown, seasonNumber = 2) => ({
    titles: { en: "Made Up" },
    episodes: { 3: { episodeNumber: 5, seasonNumber, episode: "3", title: { en: "Three" } } },
    episodeCount: 1, specialCount: 0,
    mappings: { anilist_id: MEDIA_ID, thetvdb_id: 9, imdb_id: imdbId },
})

const show = {
    id: TVMAZE_ID, name: "Made Show", externals: { imdb: "tt0000777", thetvdb: 9 },
    _embedded: { episodes: [{ id: 1, season: 1, number: 1, type: "regular", name: "One" }, { id: 2, season: 1, number: 2, type: "regular", name: "Two" }] },
}

const segments = (fields: Json = {}) => ({
    imdb_id: "tt0000042", season: 2, episode: 5, intro: null, recap: null, outro: null, post_credits: null, no_intro: false, ...fields,
})

let now = Date.UTC(2026, 10, 28)
let database: CoreDatabase | null = null
let aniZipAnswer: unknown = aniZip("tt0000042")
let introDbAnswer: unknown = segments()
let introDbUp = true
let asked: string[] = []

const httpFetch: HttpFetch = async url => {
    const answer = (body: unknown) => ({ status: 200, headers: { get: () => null }, text: async () => JSON.stringify(body) })
    if (url === METADATA_URL + MEDIA_ID) return answer(aniZipAnswer)
    if (url.startsWith(`${TVMAZE_URL}/shows/${TVMAZE_ID}?embed=episodes`)) return answer(show)
    if (url.startsWith(`${TVMAZE_URL}/shows/${TVMAZE_ID}/images`)) return answer([])
    if (url.startsWith(INTRODB_URL)) {
        asked.push(url)
        if (!introDbUp) throw new TypeError("no network")
        return answer(introDbAnswer)
    }
    throw new TypeError(`no network in tests: ${url}`)
}

const environment = {
    fetch: httpFetch,
    database: async () => database ??= await openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => now),
    now: () => now,
    sleep: async () => undefined,
    pause: async () => undefined,
} as unknown as CoreEnvironment

beforeEach(() => {
    forgetDatabases()
    database = null
    aniZipAnswer = aniZip("tt0000042")
    introDbAnswer = segments()
    introDbUp = true
    asked = []
    now = Date.UTC(2026, 10, 28)
})

describe("IntroDB", () => {
    it("asks with the IMDb number, season and episode of ani.zip and gives the parts in seconds", async () => {
        introDbAnswer = segments({ recap: { start_sec: 0, end_sec: 30 }, intro: { start_sec: 30, end_sec: 120, start_ms: 30500, end_ms: 120250 } })
        expect(await introDbSegments(MEDIA_ID, 3, environment)).toEqual({ intro: { start: 30.5, end: 120.25 }, recap: { start: 0, end: 30 }, outro: null })
        expect(asked).toEqual([`${INTRODB_URL}?imdb_id=tt0000042&season=2&episode=5`])
    })

    it("does not ask without an IMDb number, a season or the episode", async () => {
        aniZipAnswer = aniZip(null)
        expect(await introDbSegments(MEDIA_ID, 3, environment)).toBeNull()
        forgetDatabases()
        database = null
        aniZipAnswer = aniZip("tt0000042", 0)
        expect(await introDbSegments(MEDIA_ID, 3, environment)).toBeNull()
        expect(await introDbSegments(MEDIA_ID, 9, environment)).toBeNull()
        expect(asked).toEqual([])
    })

    it("takes TMDB's IMDb number when ani.zip has none, only with a TMDB token", async () => {
        aniZipAnswer = { ...aniZip(null), mappings: { anilist_id: MEDIA_ID, thetvdb_id: 9, themoviedb_id: 88 } }
        expect(await introDbSegments(MEDIA_ID, 3, environment)).toBeNull()
        expect(asked).toEqual([])
        const tmdbAsked: string[] = []
        const withToken = {
            ...environment,
            secret: async (name: string) => (name === TMDB_TOKEN_SECRET ? "made-up-token" : null),
            fetch: (async (url, init) => {
                if (!url.startsWith(TMDB_URL)) return httpFetch(url, init)
                tmdbAsked.push(url)
                const found = url === `${TMDB_URL}/tv/88/external_ids`
                return { status: found ? 200 : 404, headers: { get: () => null }, text: async () => JSON.stringify(found ? { imdb_id: "tt0000088", tvdb_id: 9 } : {}) }
            }) as HttpFetch,
        } as unknown as CoreEnvironment
        expect(await introDbSegments(MEDIA_ID, 3, withToken)).toEqual({ intro: null, recap: null, outro: null })
        expect(asked).toEqual([`${INTRODB_URL}?imdb_id=tt0000088&season=2&episode=5`])
        expect(tmdbAsked).toContain(`${TMDB_URL}/tv/88/external_ids`)
    })

    it("an empty answer has no parts; a part only when 0 <= start < end", async () => {
        expect(await introDbSegments(MEDIA_ID, 3, environment)).toEqual({ intro: null, recap: null, outro: null })
        introDbAnswer = segments({ intro: { start_sec: 50, end_sec: 50 }, outro: { start_sec: -1, end_sec: 10 } })
        now += 2 * DAY
        expect(await introDbSegments(MEDIA_ID, 3, environment)).toEqual({ intro: null, recap: null, outro: null })
    })

    it("a network failure or a bad answer is null", async () => {
        introDbUp = false
        expect(await introDbSegments(MEDIA_ID, 3, environment)).toBeNull()
        introDbUp = true
        introDbAnswer = "not json {"
        expect(await introDbSegments(MEDIA_ID, 3, environment)).toBeNull()
    })

    it("a kept answer is used without asking: found for 7 days, empty for 1 day", async () => {
        introDbAnswer = segments({ outro: { start_sec: 1300, end_sec: 1390 } })
        const first = await introDbSegments(MEDIA_ID, 3, environment)
        now += 6 * DAY
        expect(await introDbSegments(MEDIA_ID, 3, environment)).toEqual(first)
        expect(asked).toHaveLength(1)
        now += 2 * DAY
        introDbUp = false
        // asked again and failed: the kept answer stays
        expect(await introDbSegments(MEDIA_ID, 3, environment)).toEqual(first)
        expect(asked).toHaveLength(2)

        forgetDatabases()
        database = null
        asked = []
        introDbUp = true
        introDbAnswer = segments()
        await introDbSegments(MEDIA_ID, 3, environment)
        now += DAY / 2
        await introDbSegments(MEDIA_ID, 3, environment)
        expect(asked).toHaveLength(1)
        now += DAY
        await introDbSegments(MEDIA_ID, 3, environment)
        expect(asked).toHaveLength(2)
    })

    it("a TVmaze title takes the IMDb number of the kept show and TVmaze's season and episode", async () => {
        introDbAnswer = segments({ intro: { start_sec: 10, end_sec: 70 } })
        expect(await introDbSegments(-TVMAZE_ID, 2, environment)).toEqual({ intro: { start: 10, end: 70 }, recap: null, outro: null })
        expect(asked).toEqual([`${INTRODB_URL}?imdb_id=tt0000777&season=1&episode=2`])
    })

    it("has a route that reads mediaId and episode from the query", async () => {
        introDbAnswer = segments({ intro: { start_sec: 10, end_sec: 70 } })
        const matched = matchCoreRoute("GET", "/api/v1/skip/introdb")
        expect(matched).not.toBeNull()
        expect(await matched!.route.answer({ path: matched!.path, query: { mediaId: MEDIA_ID, episode: 3 }, body: null }, environment))
            .toEqual({ intro: { start: 10, end: 70 }, recap: null, outro: null })
        expect(await matched!.route.answer({ path: matched!.path, query: null, body: null }, environment)).toBeNull()
    })
})
