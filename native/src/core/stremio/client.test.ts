// geschrieben nach: öffentliche Doku des Stremio-Addon-SDK (https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/requests/defineStreamHandler.md: Anfrage-Pfad und Antwort { streams: [] }); alle Werte erfunden, kein Netz

import { describe, expect, it } from "vitest"
import type { HttpFetch } from "../anilist/client"
import { CoreError } from "../errors"
import { ADDON_NOT_JSON, ADDON_TOO_LARGE, ANSWER_MAX_CHARS, fetchStreams, streamUrlOf } from "./client"

const BASE = "https://addon.test/secret-config"

function answering(status: number, body: string, seen: string[] = []): HttpFetch {
    return async url => {
        seen.push(url)
        return { status, headers: { get: () => "application/json" }, text: async () => body }
    }
}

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

describe("fetchStreams", () => {
    it("asks the right address and keeps the colons of the id", async () => {
        const seen: string[] = []
        const streams = await fetchStreams(answering(200, JSON.stringify({ streams: [{ url: "https://cdn.test/a.mp4" }] }), seen), BASE, "series", "anilist:21:5", 1000)
        expect(seen).toEqual([`${BASE}/stream/series/anilist:21:5.json`])
        expect(streams).toHaveLength(1)
    })

    it("encodes everything else of the id", () => {
        expect(streamUrlOf(BASE, "movie", "a b/c:1")).toBe(`${BASE}/stream/movie/a%20b%2Fc:1.json`)
    })

    it("turns status 500 into a CoreError without the address", async () => {
        const error = await failureOf(fetchStreams(answering(500, "oops"), BASE, "series", "anilist:21:5", 1000))
        expect(error.status).toBe(502)
        expect(error.message).toContain("500")
        expect(error.message).not.toContain("addon.test")
        expect(error.message).not.toContain("secret-config")
    })

    it("turns an answer that is no JSON into a CoreError without the address", async () => {
        const error = await failureOf(fetchStreams(answering(200, "<html>"), BASE, "series", "anilist:21:5", 1000))
        expect(error.message).toBe(ADDON_NOT_JSON)
        expect(error.message).not.toContain("addon.test")
    })

    it("refuses an answer without a streams list", async () => {
        const error = await failureOf(fetchStreams(answering(200, JSON.stringify({ streams: "none" })), BASE, "series", "anilist:21:5", 1000))
        expect(error.message).toBe(ADDON_NOT_JSON)
    })

    it("refuses an answer larger than 2 MB", async () => {
        const error = await failureOf(fetchStreams(answering(200, JSON.stringify({ streams: [], pad: "x".repeat(ANSWER_MAX_CHARS) })), BASE, "series", "anilist:21:5", 1000))
        expect(error.message).toBe(ADDON_TOO_LARGE)
    })

    it("turns a network failure into a CoreError without the address", async () => {
        const failing: HttpFetch = async url => {
            throw new Error(`could not connect to ${url}`)
        }
        const error = await failureOf(fetchStreams(failing, BASE, "series", "anilist:21:5", 1000))
        expect(error.message).not.toContain("addon.test")
    })
})
