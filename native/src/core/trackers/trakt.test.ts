import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import type { CoreEnvironment } from "../registry"

import { forgetTrackerAdapters, TRACKER_SECRETS, trackerAvailable } from "./config"
import { DeviceFlow, runDeviceFlow } from "./device-flow"
import { forgetTrackerSenders, liveSession } from "./queue"
import { keepSession, saveAccount } from "./store"
import { traktItemOf } from "./ids"
import { registerTrakt, traktAdapter, traktHistoryBody, traktScrobbleBody } from "./trakt"
import invented from "./trakt.invented.json"

/* Trakt against a fetch double that answers with the invented answers (no request reaches Trakt), on a real SQLite. */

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
    appBuild: () => "4.5.0 (77)",
    database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => clock),
    now: () => clock,
    sleep: async (ms: number) => {
        clock += Math.max(0, ms)
    },
} as unknown as CoreEnvironment

const SESSION = { access: invented.tokenDone.access_token, refresh: invented.tokenDone.refresh_token, expiresAt: null }

function expectRequired(call: Call) {
    expect(call.url.origin).toBe("https://api.trakt.tv")
    expect(call.headers["trakt-api-version"]).toBe("2")
    expect(call.headers["trakt-api-key"]).toBe("test-client")
    expect(call.headers["Content-Type"]).toBe("application/json")
    expect(call.headers["User-Agent"]).toBe("seanime-mobile/4.5.0")
}

async function connect(session: { access: string, refresh: string | null, expiresAt: number | null } = SESSION) {
    await saveAccount("trakt", "tester", environment)
    await keepSession("trakt", session, environment)
}

function noTokenLogged() {
    const all = logs.join("\n")
    for (const token of [invented.tokenDone.access_token, invented.tokenDone.refresh_token, invented.refreshDone.access_token, invented.refreshDone.refresh_token, invented.device.device_code]) {
        expect(all).not.toContain(token)
    }
}

describe("trakt", () => {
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
        vi.stubEnv("EXPO_PUBLIC_TRAKT_CLIENT_ID", "test-client")
        registerTrakt()
        vi.spyOn(console, "log").mockImplementation((...parts: unknown[]) => {
            logs.push(parts.map(String).join(" "))
        })
    })

    afterEach(() => {
        noTokenLogged()
        vi.restoreAllMocks()
        vi.unstubAllEnvs()
    })

    it("is available only with a client id and keeps its sign-in in its own secret", () => {
        expect(trackerAvailable("trakt")).toBe(true)
        expect(TRACKER_SECRETS.trakt).toBe("seanime-core.tracker.trakt")
        vi.stubEnv("EXPO_PUBLIC_TRAKT_CLIENT_ID", "")
        expect(trackerAvailable("trakt")).toBe(false)
    })

    it("asks for a device code with the client id only, then polls at Trakt's pace until done, without a client secret", async () => {
        replies = [{ status: 200, body: invented.device }, { status: 400 }, { status: 429 }, { status: 200, body: invented.tokenDone }]
        const flow = new DeviceFlow(traktAdapter, environment)
        const code = await flow.start()
        expect(code).toEqual({ deviceCode: "trakt-device-code-123", userCode: "5055CC52", verificationUrl: "https://trakt.tv/activate", expiresIn: 600, interval: 5 })
        const started = clock
        const done = await runDeviceFlow(flow, environment)
        expect(done).toEqual({ state: "done", session: { access: SESSION.access, refresh: SESSION.refresh, expiresAt: clock + 86_400_000 } })
        // 5 s, 5 s, then 10 s after the 429
        expect(clock - started).toBe(20_000)

        expect(calls.map(call => `${call.method} ${call.url.pathname}`)).toEqual(["POST /oauth/device/code", "POST /oauth/device/token", "POST /oauth/device/token", "POST /oauth/device/token"])
        for (const call of calls) expectRequired(call)
        expect(JSON.parse(calls[0].body)).toEqual({ client_id: "test-client" })
        expect(JSON.parse(calls[1].body)).toEqual({ code: "trakt-device-code-123", client_id: "test-client" })
        for (const call of calls) expect(call.body).not.toContain("client_secret")
    })

    it("maps unknown, used and expired codes, a declined sign-in and a refused client id", async () => {
        replies = [{ status: 404 }, { status: 409 }, { status: 410 }, { status: 418 }, { status: 401 }, { status: 400 }]
        expect(await traktAdapter.checkCode("x", environment)).toEqual({ state: "expired" })
        expect(await traktAdapter.checkCode("x", environment)).toEqual({ state: "expired" })
        expect(await traktAdapter.checkCode("x", environment)).toEqual({ state: "expired" })
        expect(await traktAdapter.checkCode("x", environment)).toEqual({ state: "denied" })
        expect(await traktAdapter.checkCode("x", environment)).toEqual({ state: "denied" })
        expect(await traktAdapter.checkCode("x", environment)).toEqual({ state: "pending" })
        expect(logs.some(line => line.includes("trakt refused the client id (401)"))).toBe(true)
    })

    it("fails the code request when Trakt refuses it", async () => {
        replies = [{ status: 403 }]
        await expect(traktAdapter.requestCode(environment)).rejects.toThrow("Trakt answered 403")
    })

    it("reads the user name with the bearer token", async () => {
        replies = [{ status: 200, body: invented.userSettings }]
        expect(await traktAdapter.username(SESSION, environment)).toBe("tester")
        expect(calls[0].method).toBe("GET")
        expect(calls[0].url.pathname).toBe("/users/settings")
        expect(calls[0].headers.Authorization).toBe(`Bearer ${SESSION.access}`)
        expectRequired(calls[0])
    })

    it("renews a sign-in near the end of its 24 hours with the rotating refresh token, without a client secret", async () => {
        await connect({ ...SESSION, expiresAt: clock + 30 * 60 * 1000 })
        replies = [{ status: 200, body: invented.refreshDone }]
        const session = await liveSession("trakt", environment)
        expect(session).toEqual({ access: invented.refreshDone.access_token, refresh: invented.refreshDone.refresh_token, expiresAt: clock + 86_400_000 })
        expect(calls[0].url.pathname).toBe("/oauth/token")
        expect(JSON.parse(calls[0].body)).toEqual({ refresh_token: SESSION.refresh, client_id: "test-client", redirect_uri: "urn:ietf:wg:oauth:2.0:oob", grant_type: "refresh_token" })
        expectRequired(calls[0])
        expect((JSON.parse(secrets.get(TRACKER_SECRETS.trakt) ?? "{}") as { refresh?: string }).refresh).toBe(invented.refreshDone.refresh_token)
    })

    it("keeps the old sign-in when the refresh is refused", async () => {
        await connect({ ...SESSION, expiresAt: clock + 1000 })
        replies = [{ status: 401 }]
        expect((await liveSession("trakt", environment))?.access).toBe(SESSION.access)
        expect(logs.some(line => line.includes("trakt refresh answered 401"))).toBe(true)
    })
})

describe("trakt ids and bodies", () => {
    const media = { anilistId: 154587, malId: 52991, thetvdbId: 424536 }

    beforeEach(() => {
        logs = []
        vi.spyOn(console, "log").mockImplementation((...parts: unknown[]) => {
            logs.push(parts.map(String).join(" "))
        })
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    it("takes the episode's own TVDB id first, else the show's TVDB id with TVDB's season and number", () => {
        const own = traktItemOf(media, { number: 30 }, { tvdb: 9350138, season: 2, number: 2 })
        expect(own).toEqual({ kind: "show", ids: { tvdb: 424536 }, episode: { number: 2, season: 2, tvdb: 9350138 } })
        expect(traktScrobbleBody(own!, 12.345)).toEqual({ progress: 12.35, episode: { ids: { tvdb: 9350138 } } })
        const byShow = traktItemOf(media, { number: 30 }, { tvdb: null, season: 2, number: 2 })
        expect(traktScrobbleBody(byShow!, 80)).toEqual({ progress: 80, show: { ids: { tvdb: 424536 } }, episode: { season: 2, number: 2 } })
    })

    it("sends nothing for a movie, a special, a recap or an episode ani.zip does not place", () => {
        expect(traktItemOf({ ...media, movie: true }, null, { tvdb: 1 })).toBeNull()
        expect(traktItemOf(media, { number: 1 }, { tvdb: null, season: 0, number: 1 })).toBeNull()
        expect(traktItemOf(media, { number: 1, recap: true }, { tvdb: 5 })).toBeNull()
        expect(traktItemOf(media, { number: 1 }, null)).toBeNull()
        expect(traktItemOf({ anilistId: 1 }, { number: 1 }, { tvdb: null, season: 1, number: 1 })).toBeNull()
        expect(logs.filter(line => line.includes("tracker: not mapped"))).toHaveLength(5)
    })

    it("puts episodes with their own TVDB id alone and the others under show and season in one history request", async () => {
        const watchedAt = Date.UTC(2026, 10, 29, 12)
        const at = new Date(watchedAt).toISOString()
        const entry = (id: number, item: unknown) => ({ id, kind: "history" as const, item: String(id), payload: { item, watchedAt }, tries: 0 })
        const entries = [
            entry(1, { kind: "show", ids: { tvdb: 424536 }, episode: { number: 1, season: 1, tvdb: 9350138 } }),
            entry(2, { kind: "show", ids: { tvdb: 424536 }, episode: { number: 2, season: 1 } }),
            entry(3, { kind: "show", ids: { tvdb: 424536 }, episode: { number: 3, season: 1 } }),
            entry(4, { kind: "show", ids: { tvdb: 424536 }, episode: { number: 1, season: 2 } }),
            entry(5, { kind: "movie", ids: { tvdb: 7 } }),
        ]
        expect(traktHistoryBody(entries)).toEqual({
            episodes: [{ ids: { tvdb: 9350138 }, watched_at: at }],
            shows: [{ ids: { tvdb: 424536 }, seasons: [{ number: 1, episodes: [{ number: 2, watched_at: at }, { number: 3, watched_at: at }] }, { number: 2, episodes: [{ number: 1, watched_at: at }] }] }],
        })
        vi.stubEnv("EXPO_PUBLIC_TRAKT_CLIENT_ID", "test-client")
        calls = []
        replies = [{ status: 201, body: invented.syncHistory }]
        expect(await traktAdapter.send(entries, SESSION, environment)).toEqual({ status: 201, retryAfterSeconds: undefined })
        expect(calls[0].url.pathname).toBe("/sync/history")
        expect(calls[0].headers.Authorization).toBe(`Bearer ${SESSION.access}`)
        expectRequired(calls[0])
        replies = [{ status: 429, retryAfter: "2" }]
        expect((await traktAdapter.send(entries, SESSION, environment)).status).toBe(429)
        expect(await traktAdapter.send([entries[4]], SESSION, environment)).toEqual({ status: 200 })
        vi.unstubAllEnvs()
    })
})
