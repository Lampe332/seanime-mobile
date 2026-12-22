import { sqlDriverFor } from "@/api/client/core-database"
import { describe, expect, it } from "vitest"
import { openDatabaseSync } from "../../../test/expo-sqlite"
import { device } from "../account/__fixtures__/harness"
import { CoreError } from "../errors"
import type { CoreEnvironment } from "../registry"
import { askTmdb, TMDB_TOKEN_INVALID, TMDB_TOKEN_SECRET, TMDB_URL, tmdbRetryWait } from "./client"
import { saveTmdbToken, TMDB_FRESH_MS, tmdbExternalIds, tmdbImages, tmdbLanguageOf, tmdbSeason, tmdbStatus } from "./tmdb"

const TOKEN = "eyJ-secret-tmdb-token"
const driver = (name: string) => sqlDriverFor(openDatabaseSync(name) as never)

type Answer = { status: number, body?: unknown, headers?: Record<string, string> }
type Call = { url: string, headers: Record<string, string> }

function server(...answers: Answer[]) {
    const calls: Call[] = []
    const fetch = async (url: string, init?: { headers?: Record<string, string> }) => {
        calls.push({ url, headers: init?.headers ?? {} })
        const answer = answers.shift() ?? { status: 500 }
        const body = typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body ?? {})
        return new Response(body, { status: answer.status, headers: answer.headers })
    }
    return { calls, fetch: fetch as never }
}

function phone(fetch: unknown, token: string | null = TOKEN) {
    let time = 1_000_000
    const sleeps: number[] = []
    const one = device(driver, () => time)
    if (token) one.secrets.set(TMDB_TOKEN_SECRET, token)
    const environment = { ...one.environment, fetch, sleep: async (ms: number) => void sleeps.push(ms) } as unknown as CoreEnvironment
    return { environment, secrets: one.secrets, sleeps, pass: (ms: number) => void (time += ms) }
}

async function failure(promise: Promise<unknown>): Promise<CoreError> {
    try {
        await promise
    }
    catch (error) {
        expect(error).toBeInstanceOf(CoreError)
        return error as CoreError
    }
    throw new Error("no error")
}

const IMAGES = {
    backdrops: [{ file_path: "/b.jpg", width: 1920, height: 1080, iso_639_1: null, vote_average: 5 }],
    logos: [],
    posters: [{ file_path: "/p.jpg", width: 500, height: 750, iso_639_1: "ja", vote_average: 4 }],
}

describe("TMDB client", () => {
    it("sends the token only as a Bearer header", async () => {
        const tmdb = server({ status: 200, body: IMAGES })
        const { environment } = phone(tmdb.fetch)
        const images = await tmdbImages("tv", 1429, environment)
        expect(images?.backdrops[0]).toEqual({ path: "/b.jpg", width: 1920, height: 1080, language: null, votes: 5 })
        expect(tmdb.calls).toHaveLength(1)
        expect(tmdb.calls[0].headers.Authorization).toBe(`Bearer ${TOKEN}`)
        expect(tmdb.calls[0].url).toBe(`${TMDB_URL}/tv/1429/images?include_image_language=en,ja,null`)
        expect(tmdb.calls[0].url).not.toContain(TOKEN)
    })

    it("answers 422 with its own text for a 401, without the token", async () => {
        const tmdb = server({ status: 401, body: { status_message: `Invalid API key ${TOKEN}` } })
        const error = await failure(askTmdb({ fetch: tmdb.fetch, token: TOKEN }, "/authentication"))
        expect(error.message).toBe(TMDB_TOKEN_INVALID)
        expect(error.status).toBe(422)
        expect(error.message).not.toContain(TOKEN)
    })

    it("asks once more after a 429 with a short Retry-After", async () => {
        const tmdb = server({ status: 429, headers: { "Retry-After": "2" } }, { status: 200, body: { imdb_id: "tt0903747", tvdb_id: 81189 } })
        const { environment, sleeps } = phone(tmdb.fetch)
        expect(await tmdbExternalIds("tv", 1396, environment)).toEqual({ imdbId: "tt0903747", tvdbId: 81189 })
        expect(sleeps).toEqual([2000])
        expect(tmdb.calls).toHaveLength(2)
    })

    it("gives up after the second 429 and at once for a Retry-After over 5 s", async () => {
        const twice = server({ status: 429, headers: { "Retry-After": "1" } }, { status: 429, headers: { "Retry-After": "1" } })
        const sleeps: number[] = []
        const error = await failure(askTmdb({ fetch: twice.fetch, token: TOKEN, sleep: async ms => void sleeps.push(ms) }, "/tv/1/images"))
        expect(error.status).toBe(429)
        expect(twice.calls).toHaveLength(2)
        expect(sleeps).toEqual([1000])
        const long = server({ status: 429, headers: { "Retry-After": "30" } })
        expect((await failure(askTmdb({ fetch: long.fetch, token: TOKEN, sleep: async () => undefined }, "/tv/1/images"))).status).toBe(429)
        expect(long.calls).toHaveLength(1)
        expect(tmdbRetryWait("5")).toBe(5000)
        expect(tmdbRetryWait("6")).toBeNull()
        expect(tmdbRetryWait(null)).toBe(1000)
    })

    it("asks nothing without a token", async () => {
        const tmdb = server({ status: 200, body: IMAGES })
        const { environment } = phone(tmdb.fetch, null)
        expect(await tmdbImages("tv", 1, environment)).toBeNull()
        expect(await tmdbSeason(1, 1, "de-DE", environment)).toBeNull()
        expect(await tmdbExternalIds("movie", 1, environment)).toBeNull()
        expect(await tmdbStatus(environment)).toEqual({ enabled: false })
        expect(tmdb.calls).toHaveLength(0)
    })

    it("never puts the token into an error text or a log", async () => {
        const logs: string[] = []
        const kept = { log: console.log, warn: console.warn, error: console.error }
        const record = (...parts: unknown[]) => void logs.push(parts.map(String).join(" "))
        Object.assign(console, { log: record, warn: record, error: record })
        try {
            for (const answer of [{ status: 500, body: TOKEN }, { status: 404 }, { status: 200, body: `{${TOKEN}` }]) {
                const tmdb = server(answer)
                const error = await failure(askTmdb({ fetch: tmdb.fetch, token: TOKEN }, "/tv/1/images"))
                expect(error.message).not.toContain(TOKEN)
            }
            const broken = (async () => {
                throw new Error(`socket closed for ${TOKEN}`)
            }) as never
            const error = await failure(askTmdb({ fetch: broken, token: TOKEN }, "/tv/1/images"))
            expect(error.status).toBe(503)
            expect(error.message).not.toContain(TOKEN)
        }
        finally {
            Object.assign(console, kept)
        }
        expect(logs.join("\n")).not.toContain(TOKEN)
    })
})

describe("TMDB answers", () => {
    it("keeps a season 7 days and falls back to it when TMDB fails", async () => {
        const season = { season_number: 1, episodes: [{ episode_number: 1, name: "Pilot", overview: "Der Anfang", still_path: "/s.jpg", air_date: "2008-01-20" }] }
        const tmdb = server({ status: 200, body: season }, { status: 503 })
        const { environment, pass } = phone(tmdb.fetch)
        const first = await tmdbSeason(1396, 1, "de-DE", environment)
        expect(first?.episodes[0]).toEqual({ number: 1, name: "Pilot", overview: "Der Anfang", stillPath: "/s.jpg", airDate: "2008-01-20" })
        expect(tmdb.calls[0].url).toBe(`${TMDB_URL}/tv/1396/season/1?language=de-DE`)
        pass(TMDB_FRESH_MS - 1)
        expect(await tmdbSeason(1396, 1, "de-DE", environment)).toEqual(first)
        expect(tmdb.calls).toHaveLength(1)
        pass(2)
        expect(await tmdbSeason(1396, 1, "de-DE", environment)).toEqual(first)
        expect(tmdb.calls).toHaveLength(2)
    })

    it("keeps a token TMDB accepts, refuses one it does not and forgets it with null", async () => {
        const tmdb = server({ status: 200, body: { success: true } }, { status: 401 })
        const { environment, secrets } = phone(tmdb.fetch, null)
        const status = await saveTmdbToken({ token: `  ${TOKEN} ` }, environment)
        expect(status).toEqual({ enabled: true })
        expect(JSON.stringify(status)).not.toContain(TOKEN)
        expect(secrets.get(TMDB_TOKEN_SECRET)).toBe(TOKEN)
        expect(tmdb.calls[0].url).toBe(`${TMDB_URL}/authentication`)
        const error = await failure(saveTmdbToken({ token: "wrong" }, environment))
        expect([error.message, error.status]).toEqual([TMDB_TOKEN_INVALID, 422])
        expect(secrets.get(TMDB_TOKEN_SECRET)).toBe(TOKEN)
        expect(await saveTmdbToken({ token: null }, environment)).toEqual({ enabled: false })
        expect(secrets.has(TMDB_TOKEN_SECRET)).toBe(false)
        expect(tmdb.calls).toHaveLength(2)
    })
})

describe("tmdbLanguageOf", () => {
    it("maps every app language to TMDB locales and anything else to English", () => {
        const of = ["en", "de", "es", "fr", "ja", "ko", "pt-BR", "ru", "zh-Hans", "it", "pl", "tr", "id", "vi", "th", "ar"].map(tmdbLanguageOf)
        expect(of).toEqual(["en-US", "de-DE", "es-ES", "fr-FR", "ja-JP", "ko-KR", "pt-BR", "ru-RU", "zh-CN",
            "it-IT", "pl-PL", "tr-TR", "id-ID", "vi-VN", "th-TH", "ar-SA"])
        expect(tmdbLanguageOf("pt")).toBe("pt-BR")
        expect(tmdbLanguageOf("xx")).toBe("en-US")
    })
})
