import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import type { CoreEnvironment } from "../registry"

import { forgetTrackerAdapters, TRACKER_SECRETS, trackerAvailable } from "./config"
import { DeviceFlow, runDeviceFlow } from "./device-flow"
import { forgetTrackerSenders, sendTrackerQueue } from "./queue"
import { registerSimkl, SIMKL_BATCH, simklAdapter, simklScrobble } from "./simkl"
import invented from "./simkl.invented.json"
import { enqueueTracker, keepSession, saveAccount, sessionOf, trackerStatus } from "./store"

/* SIMKL against a fetch double that answers with the invented answers (no request reaches SIMKL), on a real SQLite. */

type Call = { url: URL, method: string, headers: Record<string, string>, body: string }
type Reply = { status: number, body?: unknown, retryAfter?: string } | "offline"

let clock = 1_000_000
let database: Promise<CoreDatabase> | null = null
const secrets = new Map<string, string>()
let calls: Call[] = []
let replies: Reply[] = []
let logs: string[] = []

const environment = {
    fetch: async (url: string, init: { method?: string, headers?: Record<string, string>, body?: string }) => {
        calls.push({ url: new URL(url), method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body ?? "" })
        const reply = replies.shift() ?? { status: 200, body: {} }
        if (reply === "offline") throw new Error("network down")
        return {
            status: reply.status,
            headers: { get: (name: string) => name.toLowerCase() === "retry-after" ? reply.retryAfter ?? null : null },
            text: async () => JSON.stringify(reply.body ?? {}),
        }
    },
    secret: async (name: string) => secrets.get(name) ?? null,
    keepSecret: async (name: string, value: string | null) => {
        if (value === null) secrets.delete(name)
        else secrets.set(name, value)
    },
    appBuild: () => "3.1.0 (42)",
    database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => clock),
    now: () => clock,
    sleep: async (ms: number) => {
        clock += Math.max(0, ms)
    },
} as unknown as CoreEnvironment

const SESSION = { access: invented.tokenDone.access_token, refresh: invented.tokenDone.refresh_token, expiresAt: null }

function expectRequired(call: Call) {
    expect(call.url.origin).toBe("https://api.simkl.com")
    expect(call.url.searchParams.get("client_id")).toBe("test-client")
    expect(call.url.searchParams.get("app-name")).toBe("seanime-mobile")
    expect(call.url.searchParams.get("app-version")).toBe("3.1.0")
    expect(call.headers["User-Agent"]).toBe("seanime-mobile/3.1.0")
}

async function connect() {
    await saveAccount("simkl", "tester", environment)
    await keepSession("simkl", SESSION, environment)
}

async function queueEpisodes(count: number) {
    for (let number = 1; number <= count; number++) {
        const payload = { item: { kind: "show", ids: { anilist: 154587, mal: 52991 }, episode: { number } }, watchedAt: clock }
        await enqueueTracker("simkl", { kind: "history", item: `154587:${number}`, payload, watchedAt: clock }, environment)
    }
}

function noTokenLogged() {
    const all = logs.join("\n")
    for (const token of [invented.tokenDone.access_token, invented.tokenDone.refresh_token, invented.refreshDone.access_token]) {
        expect(all).not.toContain(token)
    }
}

describe("simkl", () => {
    beforeEach(() => {
        forgetDatabases()
        database = null
        secrets.clear()
        calls = []
        replies = []
        logs = []
        clock = 1_000_000
        forgetTrackerAdapters()
        forgetTrackerSenders()
        vi.stubEnv("EXPO_PUBLIC_SIMKL_CLIENT_ID", "test-client")
        registerSimkl()
        vi.spyOn(console, "log").mockImplementation((...parts: unknown[]) => {
            logs.push(parts.map(String).join(" "))
        })
    })

    afterEach(() => {
        noTokenLogged()
        vi.restoreAllMocks()
        vi.unstubAllEnvs()
    })

    it("is available only with a client id", () => {
        expect(trackerAvailable("simkl")).toBe(true)
        vi.stubEnv("EXPO_PUBLIC_SIMKL_CLIENT_ID", "")
        expect(trackerAvailable("simkl")).toBe(false)
    })

    it("asks for a device code with scope \"media:read media:write\" and the required parameters, then polls until done", async () => {
        replies = [
            { status: 200, body: invented.device },
            { status: 400, body: invented.tokenPending },
            { status: 400, body: invented.tokenSlowDown },
            { status: 200, body: invented.tokenDone },
        ]
        const flow = new DeviceFlow(simklAdapter, environment)
        const code = await flow.start()
        expect(code).toEqual({ deviceCode: "dev-code-123", userCode: "ABCD1234", verificationUrl: "https://simkl.com/pin/ABCD1234", expiresIn: 900, interval: 5 })
        const done = await runDeviceFlow(flow, environment)
        expect(done).toEqual({ state: "done", session: { access: SESSION.access, refresh: SESSION.refresh, expiresAt: clock + 604_800_000 } })

        expect(calls.map(call => `${call.method} ${call.url.pathname}`)).toEqual(["POST /oauth2/device", "POST /oauth2/token", "POST /oauth2/token", "POST /oauth2/token"])
        for (const call of calls) expectRequired(call)
        const device = new URLSearchParams(calls[0].body)
        expect(device.get("scope")).toBe("media:read media:write")
        expect(device.get("client_id")).toBe("test-client")
        expect(calls[0].headers["Content-Type"]).toBe("application/x-www-form-urlencoded")
        const poll = new URLSearchParams(calls[1].body)
        expect(poll.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:device_code")
        expect(poll.get("device_code")).toBe("dev-code-123")
        expect(poll.has("client_secret")).toBe(false)
    })

    it("maps expired, denied and a refused client id", async () => {
        replies = [{ status: 400, body: invented.tokenExpired }, { status: 400, body: invented.tokenDenied }, { status: 401, body: { error: "invalid_client" } }]
        expect(await simklAdapter.checkCode("x", environment)).toEqual({ state: "expired" })
        expect(await simklAdapter.checkCode("x", environment)).toEqual({ state: "denied" })
        expect(await simklAdapter.checkCode("x", environment)).toEqual({ state: "denied" })
    })

    it("reads the user name with the bearer token", async () => {
        replies = [{ status: 200, body: invented.userSettings }]
        expect(await simklAdapter.username(SESSION, environment)).toBe("tester")
        expect(calls[0].method).toBe("GET")
        expect(calls[0].url.pathname).toBe("/users/settings")
        expect(calls[0].headers.Authorization).toBe(`Bearer ${SESSION.access}`)
        expectRequired(calls[0])
    })

    it("scrobbles start, pause and stop live with AniList and MAL ids, the episode number only and progress rounded to 2 decimals", async () => {
        const item = { kind: "show" as const, ids: { anilist: 154587, mal: 52991 }, episode: { number: 3 } }
        replies = [{ status: 201, body: invented.scrobbleStart }, { status: 201 }, { status: 201, body: invented.scrobbleStop }]
        expect(await simklScrobble("start", item, 0, SESSION, environment)).toBe(201)
        expect(await simklScrobble("pause", item, 42.123, SESSION, environment)).toBe(201)
        expect(await simklScrobble("stop", item, 85, SESSION, environment)).toBe(201)
        expect(calls.map(call => call.url.pathname)).toEqual(["/scrobble/start", "/scrobble/pause", "/scrobble/stop"])
        for (const call of calls) expectRequired(call)
        expect(JSON.parse(calls[1].body)).toEqual({ progress: 42.12, anime: { ids: { anilist: "154587", mal: "52991" } }, episode: { number: 3 } })
        expect((JSON.parse(calls[2].body) as { progress: number }).progress).toBe(85)
        for (const call of calls) expect(call.body).not.toContain("season")
        replies = [{ status: 201 }, { status: 201 }]
        await simklScrobble("stop", item, 85.456, SESSION, environment)
        await simklScrobble("stop", item, 120, SESSION, environment)
        expect(calls.slice(3).map(call => (JSON.parse(call.body) as { progress: number }).progress)).toEqual([85.46, 100])
    })

    it("sends a movie with its anidb id when there is no MAL id, and a network error as status 0", async () => {
        replies = ["offline"]
        expect(await simklScrobble("start", { kind: "movie", ids: { anidb: 77 } }, 0, SESSION, environment)).toBe(0)
        expect(JSON.parse(calls[0].body)).toEqual({ progress: 0, movie: { ids: { anidb: "77" } } })
    })

    it("sends /sync/history plural (anime with episodes, no season) in batches of at most 50, 1.1 s apart", async () => {
        await connect()
        await queueEpisodes(60)
        replies = [{ status: 201, body: invented.syncHistory }, { status: 201, body: invented.syncHistory }]
        await sendTrackerQueue("simkl", environment)
        expect(calls.map(call => call.url.pathname)).toEqual(["/sync/history", "/sync/history"])
        const first = JSON.parse(calls[0].body) as { anime: { ids: unknown, episodes: { number: number, watched_at: string }[] }[] }
        const second = JSON.parse(calls[1].body) as typeof first
        expect(SIMKL_BATCH).toBe(50)
        expect(Object.keys(first)).toEqual(["anime"])
        expect(first.anime).toHaveLength(1)
        expect(first.anime[0].ids).toEqual({ anilist: "154587", mal: "52991" })
        expect(first.anime[0].episodes).toHaveLength(50)
        expect(first.anime[0].episodes[0]).toEqual({ number: 1, watched_at: new Date(1_000_000).toISOString() })
        expect(second.anime[0].episodes).toHaveLength(10)
        expect(calls[0].body).not.toContain("season")
        expect(calls[0].headers.Authorization).toBe(`Bearer ${SESSION.access}`)
        expectRequired(calls[0])
        expect((await trackerStatus("simkl", environment)).waiting).toBe(0)
    })

    it("waits on 429 as SIMKL says and backs off on 5xx through the queue", async () => {
        await connect()
        await queueEpisodes(1)
        replies = [{ status: 429, retryAfter: "3" }, { status: 503 }, { status: 201, body: invented.syncHistory }]
        const start = clock
        await sendTrackerQueue("simkl", environment)
        expect(calls).toHaveLength(3)
        expect(clock - start).toBeGreaterThanOrEqual(3000 + 5000)
        expect((await trackerStatus("simkl", environment)).waiting).toBe(0)
    })

    it("renews the sign-in once on 401 and sends again with the new token", async () => {
        await connect()
        await queueEpisodes(1)
        replies = [{ status: 401 }, { status: 200, body: invented.refreshDone }, { status: 201, body: invented.syncHistory }]
        await sendTrackerQueue("simkl", environment)
        expect(calls.map(call => call.url.pathname)).toEqual(["/sync/history", "/oauth2/token", "/sync/history"])
        const renew = new URLSearchParams(calls[1].body)
        expect(renew.get("grant_type")).toBe("refresh_token")
        expect(renew.get("refresh_token")).toBe(SESSION.refresh)
        expect(calls[2].headers.Authorization).toBe(`Bearer ${invented.refreshDone.access_token}`)
        // the refresh token slides and is not rotated: the old one stays, the new access token lives 7 days
        const renewed = await sessionOf("simkl", environment)
        expect(renewed).toMatchObject({ access: invented.refreshDone.access_token, refresh: SESSION.refresh })
        expect(renewed?.expiresAt).toBeGreaterThan(clock + 604_800_000 - 5000)
    })

    it("renews a sign-in whose 7 days are over before sending", async () => {
        await saveAccount("simkl", "tester", environment)
        await keepSession("simkl", { ...SESSION, expiresAt: clock - 1 }, environment)
        await queueEpisodes(1)
        replies = [{ status: 200, body: { access_token: "simkl-access-renewed", token_type: "bearer" } }, { status: 201, body: invented.syncHistory }]
        await sendTrackerQueue("simkl", environment)
        expect(calls.map(call => call.url.pathname)).toEqual(["/oauth2/token", "/sync/history"])
        expect(new URLSearchParams(calls[0].body).get("grant_type")).toBe("refresh_token")
        expect(calls[1].headers.Authorization).toBe("Bearer simkl-access-renewed")
        // without expires_in SIMKL's 7 days count
        expect((await sessionOf("simkl", environment))?.expiresAt).toBe(clock + 7 * 24 * 60 * 60 * 1000)
    })

    it.each([429, 500, 503])("stays connected when the renewal answers %i", async status => {
        await connect()
        await queueEpisodes(2)
        replies = [{ status: 401 }, { status }]
        await sendTrackerQueue("simkl", environment)
        const overview = await trackerStatus("simkl", environment)
        expect(overview.signedOut).toBe(false)
        expect(overview.waiting).toBe(2)
        expect(secrets.has(TRACKER_SECRETS.simkl)).toBe(true)
    })

    it("asks to connect again when the refresh is refused, and keeps the entries", async () => {
        await connect()
        await queueEpisodes(2)
        replies = [{ status: 401 }, { status: 401, body: { error: "invalid_grant" } }]
        await sendTrackerQueue("simkl", environment)
        const status = await trackerStatus("simkl", environment)
        expect(status.signedOut).toBe(true)
        expect(status.waiting).toBe(2)
        expect(secrets.has(TRACKER_SECRETS.simkl)).toBe(false)
    })
})
