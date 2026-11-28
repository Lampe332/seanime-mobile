// geschrieben nach: plex.invented.json (erfunden) und Seanime_Medienserver_Metadaten_Plan.md §3 Plex "Anmeldung" und §8, Lauf P2. plex.tv und der Server sind Test-Doubles, keine Anfrage verlässt den Test

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import type { HttpFetch } from "../anilist/client"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { MEDIASERVER_TOKEN_SECRET, forgetServerSource } from "../jellyfin/source"
import { type CoreEnvironment, matchCoreRoute } from "../registry"
import invented from "./plex.invented.json"
import { MEDIASERVER_ACCOUNT_SECRET } from "./sign-in"

type Json = Record<string, unknown>
const ACCOUNT_TOKEN = "tok-plex-account-invented"
const SECRETS = [ACCOUNT_TOKEN, "tok-plex-server-a", "tok-plex-server-b"]

let now = Date.parse("2026-11-28T12:05:00Z")
let database: CoreDatabase | null = null
/** What plex.tv answers for the PIN and the account's servers */
let confirmed = false
let resources: unknown = invented.resources
let calls: string[] = []
let background: Promise<unknown>[] = []
const secrets = new Map<string, string>()

const answer = (code: number, data: unknown) => ({ status: code, headers: { get: () => null }, text: async () => (data === undefined ? "" : JSON.stringify(data)) })

const httpFetch = (async (address: string) => {
    calls.push(address)
    const url = new URL(address)
    if (url.host === "plex.tv" && url.pathname === "/api/v2/pins") return answer(201, invented.pin)
    if (url.host === "plex.tv" && url.pathname === `/api/v2/pins/${invented.pin.id}`) return answer(200, confirmed ? invented.pinConfirmed : invented.pin)
    if (url.host === "plex.tv" && url.pathname === "/api/v2/user") return answer(200, invented.user)
    if (url.host === "clients.plex.tv" && url.pathname === "/api/v2/resources") return answer(200, resources)
    if (url.pathname === "/identity") return answer(200, invented.identity)
    if (url.pathname.startsWith("/:/")) return answer(200, undefined)
    return answer(404, {})
}) as unknown as HttpFetch

const environment = {
    fetch: httpFetch,
    secret: async (name: string) => secrets.get(name) ?? null,
    keepSecret: async (name: string, value: string | null) => void (value === null ? secrets.delete(name) : secrets.set(name, value)),
    database: async () => database ??= await openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => now),
    now: () => now,
    pause: async () => {},
    unasked: (_what: string, work: () => Promise<unknown>) => {
        const running = work()
        background.push(running)
        return running
    },
} as unknown as CoreEnvironment

async function call(method: string, endpoint: string, body: unknown = null): Promise<Json> {
    const matched = matchCoreRoute(method, endpoint)
    if (!matched) throw new Error(`no route ${method} ${endpoint}`)
    const result = await matched.route.answer({ path: matched.path, query: null, body }, environment) as Json
    for (const secret of SECRETS) expect(JSON.stringify(result ?? null)).not.toContain(secret)
    return result
}

const check = () => call("POST", "/api/v1/mediaserver/plex/pin/check", { pinId: invented.pin.id })

/** The whole sign-in: PIN, its confirmation, the first server */
async function signInWithPlex() {
    await call("POST", "/api/v1/mediaserver/plex/pin")
    confirmed = true
    await check()
    return await call("POST", "/api/v1/mediaserver/plex/server", { serverId: "srv-plex-a" })
}

beforeEach(() => {
    forgetDatabases()
    forgetServerSource()
    database = null
    confirmed = false
    resources = invented.resources
    calls = []
    background = []
    secrets.clear()
    now = Date.parse("2026-11-28T12:05:00Z")
})

afterEach(async () => {
    await Promise.all(background.map(work => work.catch(() => undefined)))
})

describe("sign in with plex, over the routes", () => {
    it("gives a PIN and its page; the check says waiting until the PIN is confirmed, then the account's servers", async () => {
        const pin = await call("POST", "/api/v1/mediaserver/plex/pin")
        expect(pin).toMatchObject({ pinId: invented.pin.id })
        expect(typeof pin.authUrl).toBe("string")
        await expect(check()).resolves.toEqual({ state: "waiting" })
        expect(secrets.has(MEDIASERVER_ACCOUNT_SECRET)).toBe(false)
        confirmed = true
        await expect(check()).resolves.toEqual({ state: "servers", servers: [{ id: "srv-plex-a", name: "Wohnzimmer" }, { id: "srv-plex-b", name: "Büro" }] })
        expect(secrets.get(MEDIASERVER_ACCOUNT_SECRET)).toBe(ACCOUNT_TOKEN)
        for (const address of calls) for (const secret of SECRETS) expect(address).not.toContain(secret)
    })

    it("answers an expired PIN with 410 and keeps no account", async () => {
        now = Date.parse("2026-11-28T12:31:00Z")
        await expect(check()).rejects.toMatchObject({ status: 410 })
        expect(secrets.has(MEDIASERVER_ACCOUNT_SECRET)).toBe(false)
    })

    it("answers an account without servers with 404 and forgets the account token", async () => {
        confirmed = true
        resources = []
        await expect(check()).rejects.toMatchObject({ status: 404 })
        expect(secrets.has(MEDIASERVER_ACCOUNT_SECRET)).toBe(false)
    })

    it("answers a check without a whole-number pinId with 400 and asks nobody", async () => {
        await expect(call("POST", "/api/v1/mediaserver/plex/pin/check", { pinId: "4711" })).rejects.toMatchObject({ status: 400 })
        expect(calls).toEqual([])
    })

    it("signs in to the chosen server; signing out removes the server's and the account's token", async () => {
        const status = await signInWithPlex()
        expect(status).toMatchObject({ signedIn: true, kind: "plex" })
        expect(secrets.get(MEDIASERVER_TOKEN_SECRET)).toBe("tok-plex-server-a")
        expect(secrets.get(MEDIASERVER_ACCOUNT_SECRET)).toBe(ACCOUNT_TOKEN)
        await expect(call("POST", "/api/v1/mediaserver/logout")).resolves.toMatchObject({ signedIn: false })
        expect(secrets.has(MEDIASERVER_TOKEN_SECRET)).toBe(false)
        expect(secrets.has(MEDIASERVER_ACCOUNT_SECRET)).toBe(false)
    })

    it("sends no report to Plex while \"progress to the server\" is off, and a scrobble once it is on", async () => {
        await signInWithPlex()
        await Promise.all(background.map(work => work.catch(() => undefined)))
        const watched = { kind: "watched", episodeId: "301", positionSeconds: 1400 }
        await call("PATCH", "/api/v1/mediaserver/settings", { sendProgress: false })
        calls = []
        await expect(call("POST", "/api/v1/mediaserver/playback", watched)).resolves.toBe(false)
        expect(calls.filter(address => address.includes("/:/"))).toEqual([])
        await call("PATCH", "/api/v1/mediaserver/settings", { sendProgress: true })
        await expect(call("POST", "/api/v1/mediaserver/playback", watched)).resolves.toBe(true)
        expect(calls.filter(address => new URL(address).pathname === "/:/scrobble")).toHaveLength(1)
        for (const address of calls) for (const secret of SECRETS) expect(address).not.toContain(secret)
    })
})
