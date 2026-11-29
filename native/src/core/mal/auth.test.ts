import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { anilistChanges } from "../database/schema"
import { CoreError } from "../errors"
import type { CoreEnvironment, CoreRequest } from "../registry"

import { chooseListService, finishMalLogin, logoutMal, MAL_CANCELLED, malStatus, randomText, startMalLogin } from "./auth"
import invented from "./auth.invented.json"
import { forgetMalClient, malSessionOf } from "./client"
import { MAL_LOGIN_SECRET, MAL_TOKEN_URL } from "./config"

/* Signing in to MAL with PKCE against a fetch double, and choosing the list service. */

type Sent = { url: string, body: string | undefined }
const MINUTE = 60 * 1000
let clock = 1_000_000
let database: Promise<CoreDatabase> | null = null
const secrets = new Map<string, string>()
const sent: Sent[] = []
let replies: { status: number, body: unknown }[] = []
const logs: string[] = []

const environment = {
    fetch: async (url: string, init: { body?: string }) => {
        sent.push({ url, body: init.body })
        const reply = replies.shift() ?? { status: 500, body: {} }
        return new Response(JSON.stringify(reply.body), { status: reply.status })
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

const request = (body: unknown) => ({ body }) as unknown as CoreRequest
const REDIRECT = "seanime-native://auth/mal"

async function started() {
    const { url } = await startMalLogin(request({ redirectUri: REDIRECT }), environment)
    return new URL(url).searchParams
}

async function signIn(me: unknown = invented.me) {
    const params = await started()
    replies = [{ status: 200, body: invented.token }, { status: 200, body: me }]
    return finishMalLogin(request({ code: "invented-code", state: params.get("state") }), environment)
}

async function waitingChange(account: string, mediaId: number) {
    const db = await environment.database()
    await db.insert(anilistChanges).values({ account, mediaId, kind: "ANIME", action: "save", change: {}, createdAt: clock, changedAt: clock })
}

const failureOf = (promise: Promise<unknown>) => promise.then(() => null, (error: unknown) => error as CoreError)

describe("MAL sign-in", () => {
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

    it("is not available without a client ID, and does not crash", async () => {
        vi.stubEnv("EXPO_PUBLIC_MAL_CLIENT_ID", "")
        await expect(malStatus(environment)).resolves.toMatchObject({ available: false, connected: false, listService: "anilist" })
        await expect(failureOf(startMalLogin(request({ redirectUri: REDIRECT }), environment))).resolves.toMatchObject({ status: 503 })
    })

    it("starts the sign-in with a plain PKCE challenge, field by field", async () => {
        const { url } = await startMalLogin(request({ redirectUri: REDIRECT }), environment)
        const address = new URL(url)
        expect(`${address.origin}${address.pathname}`).toBe("https://myanimelist.net/v1/oauth2/authorize")
        const params = address.searchParams
        expect([...params.keys()].sort()).toEqual(["client_id", "code_challenge", "code_challenge_method", "redirect_uri", "response_type", "state"])
        expect(params.get("response_type")).toBe("code")
        expect(params.get("client_id")).toBe("test-mal-client")
        expect(params.get("redirect_uri")).toBe(REDIRECT)
        expect(params.get("code_challenge_method")).toBe("plain")
        expect(params.get("code_challenge")).toMatch(/^[A-Za-z0-9\-._~]{64}$/)
        expect(params.get("state")).toMatch(/^[A-Za-z0-9]{32}$/)
        expect(JSON.parse(secrets.get(MAL_LOGIN_SECRET)!)).toEqual({ verifier: params.get("code_challenge"), state: params.get("state"), redirectUri: REDIRECT, createdAt: clock })
        await expect(failureOf(startMalLogin(request({ redirectUri: "https://evil.test/auth/mal" }), environment))).resolves.toMatchObject({ status: 400 })
    })

    it("spreads random bytes evenly and drops those past the last whole round", () => {
        const bytes = [255, 0, 1, 248, 65]
        const text = randomText({ randomBytes: (length: number) => new Uint8Array(length).map((_, i) => bytes[i] ?? 2) } as unknown as CoreEnvironment, 3, "abcdefgh".repeat(31))
        expect(text).toBe("abb")
    })

    it("finishes with the code, the verifier and the redirect, and keeps the account", async () => {
        const params = await started()
        replies = [{ status: 200, body: invented.token }, { status: 200, body: invented.me }]
        const status = await finishMalLogin(request({ code: "invented-code", state: params.get("state") }), environment)
        expect(status).toMatchObject({ available: true, connected: true, signedOut: false, username: "invented_user", listService: "anilist", waiting: 0 })
        expect(sent[0]!.url).toBe(MAL_TOKEN_URL)
        expect(Object.fromEntries(new URLSearchParams(sent[0]!.body))).toEqual({
            client_id: "test-mal-client",
            grant_type: "authorization_code",
            code: "invented-code",
            code_verifier: params.get("code_challenge"),
            redirect_uri: REDIRECT,
        })
        expect(sent[1]!.url).toBe("https://api.myanimelist.net/v2/users/@me")
        await expect(malSessionOf(environment)).resolves.toMatchObject({ access: "invented-access-1", refresh: "invented-refresh-1" })
        expect(secrets.has(MAL_LOGIN_SECRET)).toBe(false)
        expect(logs.join("\n")).not.toMatch(/invented-(access|refresh|code)|code_verifier/)
        expect(logs.join("\n")).not.toContain(params.get("code_challenge")!)
    })

    it("turns away a wrong, an old and a missing state; the same link twice keeps the first sign-in", async () => {
        let params = await started()
        await expect(failureOf(finishMalLogin(request({ code: "invented-code", state: "wrong" }), environment))).resolves.toMatchObject({ status: 400 })
        expect(secrets.has(MAL_LOGIN_SECRET)).toBe(true)
        await expect(failureOf(finishMalLogin(request({ code: "invented-code" }), environment))).resolves.toMatchObject({ status: 400 })

        clock += 11 * MINUTE
        await expect(failureOf(finishMalLogin(request({ code: "invented-code", state: params.get("state") }), environment))).resolves.toMatchObject({ status: 400 })
        expect(secrets.has(MAL_LOGIN_SECRET)).toBe(false)
        await expect(failureOf(finishMalLogin(request({ code: "invented-code", state: params.get("state") }), environment))).resolves.toMatchObject({ status: 400 })
        expect(sent).toHaveLength(0)

        params = await started()
        replies = [{ status: 200, body: invented.token }, { status: 200, body: invented.me }]
        const link = request({ code: "invented-code", state: params.get("state") })
        await finishMalLogin(link, environment)
        await expect(finishMalLogin(link, environment)).resolves.toMatchObject({ connected: true, username: "invented_user" })
        expect(sent).toHaveLength(2)
    })

    it("says the sign-in was cancelled on access_denied, and names a refused code without its text", async () => {
        let params = await started()
        await expect(failureOf(finishMalLogin(request({ error: "access_denied", state: params.get("state") }), environment))).resolves.toMatchObject({ status: 400, message: MAL_CANCELLED })
        params = await started()
        replies = [{ status: 400, body: invented.invalidGrant }]
        const error = await failureOf(finishMalLogin(request({ code: "invented-code", state: params.get("state") }), environment))
        expect(error).toBeInstanceOf(CoreError)
        expect(error?.status).toBe(400)
        expect(error?.message).not.toMatch(/invented/)
        await expect(malStatus(environment)).resolves.toMatchObject({ connected: false })
    })

    it("forgets the old account's waiting changes when another MAL account signs in", async () => {
        await signIn()
        await waitingChange("mal:invented_user", 1)
        await expect(malStatus(environment)).resolves.toMatchObject({ waiting: 1 })
        await expect(signIn(invented.otherMe)).resolves.toMatchObject({ username: "other_user", waiting: 0 })
        const db = await environment.database()
        await expect(db.select().from(anilistChanges)).resolves.toHaveLength(0)
    })

    it("chooses MAL only when connected and asks before dropping waiting changes", async () => {
        await expect(failureOf(chooseListService(request({ service: "mal" }), environment))).resolves.toMatchObject({ status: 400 })
        await expect(failureOf(chooseListService(request({ service: "kitsu" }), environment))).resolves.toMatchObject({ status: 400 })
        await signIn()
        await waitingChange("anilist-user", 7)
        const refusal = await failureOf(chooseListService(request({ service: "mal" }), environment))
        expect(refusal).toMatchObject({ status: 409, extra: { waiting: 1 } })
        await expect(chooseListService(request({ service: "mal", discardWaiting: true }), environment)).resolves.toMatchObject({ listService: "mal" })
        const db = await environment.database()
        await expect(db.select().from(anilistChanges)).resolves.toHaveLength(0)
        await expect(chooseListService(request({ service: "mal" }), environment)).resolves.toMatchObject({ listService: "mal" })
    })

    it("signs out back to AniList", async () => {
        await signIn()
        await chooseListService(request({ service: "mal" }), environment)
        await expect(logoutMal(request({}), environment)).resolves.toMatchObject({ connected: false, username: null, listService: "anilist" })
        await expect(malSessionOf(environment)).resolves.toBeNull()
    })
})
