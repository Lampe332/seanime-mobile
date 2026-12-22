import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import type { CoreEnvironment } from "../registry"

import invented from "./auth.invented.json"
import { askMal, changeMal, forgetMalClient, keepMalSession, MalFailure, malSessionOf, renewMalSession, malStateOf, writeMalState } from "./client"
import { MAL_SESSION_SECRET, MAL_TOKEN_URL } from "./config"

/* The one way to MAL against a fetch double: one timeline, renewal, 401, 429, nothing secret in logs or errors. */

type Sent = { url: string, method: string, headers: Record<string, string>, body: string | undefined, at: number }
type Reply = { status: number, body?: unknown, headers?: Record<string, string> } | "throw"

const HOUR = 60 * 60 * 1000
let clock = 1_000_000
let database: Promise<CoreDatabase> | null = null
const secrets = new Map<string, string>()
const sent: Sent[] = []
let replies: ((request: Sent) => Reply)[] = []
const logs: string[] = []

const environment = {
    fetch: async (url: string, init: { method: string, headers: Record<string, string>, body?: string }) => {
        const request = { url, method: init.method, headers: init.headers, body: init.body, at: clock }
        sent.push(request)
        const reply = replies.shift()?.(request) ?? { status: 500 }
        if (reply === "throw") throw new TypeError("Network request failed")
        const text = reply.body === undefined ? "" : typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body)
        return new Response(text, { status: reply.status, headers: reply.headers })
    },
    secret: async (name: string) => secrets.get(name) ?? null,
    keepSecret: async (name: string, value: string | null) => {
        if (value === null) secrets.delete(name)
        else secrets.set(name, value)
    },
    database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => clock),
    now: () => clock,
    sleep: async (ms: number) => {
        clock += Math.max(0, ms)
    },
} as unknown as CoreEnvironment

const answer = (body: unknown, status = 200, headers?: Record<string, string>) => () => ({ status, body, headers })
const tokenCalls = () => sent.filter(request => request.url === MAL_TOKEN_URL)

async function signedIn(expiresIn = 30 * 24 * HOUR) {
    await keepMalSession(environment, { access: "invented-access-1", refresh: "invented-refresh-1", expiresAt: clock + expiresIn })
    await writeMalState(environment, { username: "invented_user", userId: 4242 })
}

describe("MAL client", () => {
    beforeEach(() => {
        forgetDatabases()
        forgetMalClient()
        database = null
        secrets.clear()
        sent.length = 0
        replies = []
        logs.length = 0
        clock = 1_000_000
        vi.stubEnv("EXPO_PUBLIC_MAL_CLIENT_ID", "test-mal-client")
        vi.spyOn(console, "log").mockImplementation((...parts: unknown[]) => {
            logs.push(parts.map(String).join(" "))
        })
    })
    afterEach(() => {
        vi.unstubAllEnvs()
        vi.restoreAllMocks()
    })

    it("asks with the sign-in and keeps 1.1 s between all requests", async () => {
        await signedIn()
        replies = [answer(invented.me), answer({ data: [] }), answer(null, 200)]
        await expect(askMal(environment, "/users/@me", { fields: "picture", skip: undefined })).resolves.toEqual(invented.me)
        await Promise.all([askMal(environment, "/anime/1"), changeMal(environment, "PATCH", "/anime/1/my_list_status", { status: "watching", score: 8 })])
        expect(sent.map(request => request.url)).toEqual([
            "https://api.myanimelist.net/v2/users/@me?fields=picture",
            "https://api.myanimelist.net/v2/anime/1",
            "https://api.myanimelist.net/v2/anime/1/my_list_status",
        ])
        expect(sent[0]!.headers.Authorization).toBe("Bearer invented-access-1")
        expect(sent[2]!.body).toBe("status=watching&score=8")
        expect(sent[2]!.headers["Content-Type"]).toBe("application/x-www-form-urlencoded")
        expect(sent[1]!.at - sent[0]!.at).toBeGreaterThanOrEqual(1100)
        expect(sent[2]!.at - sent[1]!.at).toBeGreaterThanOrEqual(1100)
    })

    it("renews the sign-in when less than 24 h are left, not before", async () => {
        await signedIn(48 * HOUR)
        replies = [answer({})]
        await askMal(environment, "/anime/1")
        expect(tokenCalls()).toHaveLength(0)

        clock += 25 * HOUR
        replies = [answer(invented.renewed), answer({})]
        await askMal(environment, "/anime/1")
        expect(new URLSearchParams(tokenCalls()[0]!.body)).toEqual(new URLSearchParams({ grant_type: "refresh_token", refresh_token: "invented-refresh-1", client_id: "test-mal-client" }))
        expect(sent.at(-1)!.headers.Authorization).toBe("Bearer invented-access-2")
        await expect(malSessionOf(environment)).resolves.toEqual({ access: "invented-access-2", refresh: "invented-refresh-2", expiresAt: clock - 1100 + 2678400 * 1000 })
    })

    it("renews once when two requests need it at the same time", async () => {
        await signedIn(HOUR)
        replies = [answer(invented.renewed), answer({}), answer({})]
        await Promise.all([askMal(environment, "/anime/1"), askMal(environment, "/anime/2")])
        expect(tokenCalls()).toHaveLength(1)
        expect(sent.slice(1).map(request => request.headers.Authorization)).toEqual(["Bearer invented-access-2", "Bearer invented-access-2"])
    })

    it("stays signed out when the user disconnects while the sign-in is renewed", async () => {
        await signedIn(HOUR)
        const old = (await malSessionOf(environment))!
        replies = [() => {
            secrets.delete(MAL_SESSION_SECRET)
            return { status: 200, body: invented.renewed }
        }]
        await expect(askMal(environment, "/anime/1")).rejects.toMatchObject({ kind: "signedOut" })
        expect(secrets.has(MAL_SESSION_SECRET)).toBe(false)
        // and a request that still has the old sign-in does not renew it
        await expect(renewMalSession(environment, old)).resolves.toBeNull()
        expect(sent).toHaveLength(1)
    })

    it("signs out when MAL refuses the renewal, without the token in the error or the log", async () => {
        await signedIn(HOUR)
        replies = [answer(invented.invalidGrant, 400)]
        const error = await askMal(environment, "/anime/1").catch((caught: unknown) => caught)
        expect(error).toBeInstanceOf(MalFailure)
        expect((error as MalFailure).kind).toBe("signedOut")
        expect((await malStateOf(environment))?.signedOut).toBe(true)
        expect(secrets.has(MAL_SESSION_SECRET)).toBe(false)
        expect(sent).toHaveLength(1)
        expect(JSON.stringify([String(error), logs])).not.toMatch(/invented-(access|refresh)/)
    })

    it("renews once on a 401 and repeats; a second 401 signs out", async () => {
        await signedIn()
        replies = [answer(invented.invalidToken, 401), answer(invented.renewed), answer({ id: 1 })]
        await expect(askMal(environment, "/anime/1")).resolves.toEqual({ id: 1 })
        expect(sent.map(request => request.headers.Authorization ?? "token")).toEqual(["Bearer invented-access-1", "token", "Bearer invented-access-2"])

        replies = [answer(invented.invalidToken, 401), answer(invented.renewed), answer(invented.invalidToken, 401)]
        await keepMalSession(environment, { access: "invented-access-1", refresh: "invented-refresh-1", expiresAt: null })
        await expect(askMal(environment, "/anime/1")).rejects.toMatchObject({ kind: "signedOut" })
        expect((await malStateOf(environment))?.signedOut).toBe(true)
        expect(logs.join("\n")).not.toMatch(/invented-(access|refresh)/)
    })

    it("sits out 429 up to 10 s, fails beyond, and names failures without the answer's text", async () => {
        await signedIn()
        replies = [answer("", 429, { "Retry-After": "2" }), answer({ id: 1 })]
        const before = clock
        await expect(askMal(environment, "/anime/1")).resolves.toEqual({ id: 1 })
        expect(clock - before).toBeGreaterThanOrEqual(2000)

        replies = [answer("", 429, { "Retry-After": "30" })]
        await expect(askMal(environment, "/anime/1")).rejects.toMatchObject({ kind: "unreachable", status: 429 })
        replies = [answer("<html>blocked</html>", 403), answer("<html>blocked</html>", 403), answer("<html>blocked</html>", 403)]
        await expect(askMal(environment, "/anime/1")).rejects.toMatchObject({ kind: "unreachable", status: 403 })
        replies = [answer(invented.notFound, 404)]
        await expect(askMal(environment, "/anime/9")).rejects.toMatchObject({ kind: "notFound", message: "MyAnimeList GET /anime/9: 404 (not_found)" })
        replies = [() => "throw"]
        await expect(askMal(environment, "/anime/1")).rejects.toMatchObject({ kind: "unreachable", status: 0 })
    })

    it("does not ask without a sign-in", async () => {
        await expect(askMal(environment, "/anime/1")).rejects.toMatchObject({ kind: "signedOut" })
        expect(sent).toHaveLength(0)
    })
})
