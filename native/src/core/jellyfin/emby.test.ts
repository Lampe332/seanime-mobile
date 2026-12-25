// geschrieben nach: server-settings.test.ts (Test-Double, Umgebung) und Seanime_Medienserver_Metadaten_Plan.md (Lauf E1); Server, Namen, Token und Passwort sind erfunden

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import type { HttpFetch } from "../anilist/client"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { type CoreEnvironment, matchCoreRoute } from "../registry"
import { type JellyfinSession, episodeOfItem, jellyfinUrl, serverHeaders, tellServer } from "./client"
import emby from "./emby.invented.json"
import { playbackCalls } from "./playback"
import { forgetServerSource, refreshServerLibrary, serverSettingsOf } from "./source"
import { serverStreamAddress, serverSubtitleTracks } from "./server"

type Json = Record<string, unknown>
const HOST = "http://emby.example:8096"
const BASE = `${HOST}/emby`
const TOKEN = emby.auth.AccessToken
const USER = emby.auth.User.Id
const PASSWORD = "made-up-password-e1"

let database: CoreDatabase | null = null
/** What /System/Info/Public names as product; set to Jellyfin's to play a Jellyfin server */
let product = emby.info.ProductName
/** Set: nothing answers under /emby (a server that is no Emby) */
let missing = false
let calls: { url: string, headers: Record<string, string> }[] = []
let background: Promise<unknown>[] = []
const secrets = new Map<string, string>()

const answer = (code: number, data: unknown) => ({ status: code, headers: { get: () => null }, text: async () => JSON.stringify(data) })

/** Emby answers under / and /emby alike, and only takes a sign-in that comes with X-Emby-Authorization */
const httpFetch = (async (url: string, init: { headers?: Record<string, string>, body?: string }) => {
    if (!url.startsWith(HOST)) throw new TypeError(`no network in tests: ${url}`)
    const headers = init.headers ?? {}
    calls.push({ url, headers })
    const rest = url.slice(HOST.length).split("?")[0]
    if (missing && rest.startsWith("/emby")) return answer(404, {})
    const path = rest.replace(/^\/emby/, "")
    if (path === "/System/Info/Public") return answer(200, { ...emby.info, ProductName: product })
    if (path === "/Users/AuthenticateByName") {
        if (!headers["X-Emby-Authorization"]) return answer(401, {})
        const sent = JSON.parse(init.body ?? "{}") as { Pw?: string }
        return sent.Pw === PASSWORD ? answer(200, emby.auth) : answer(401, {})
    }
    if (headers["X-Emby-Token"] !== TOKEN) return answer(401, {})
    if (path === `/Users/${USER}/Items`) return answer(200, emby.items)
    const shows = emby.shows as Record<string, { seasons: unknown, episodes: unknown }>
    const [, id, kind] = /^\/Shows\/([^/]+)\/(Seasons|Episodes)$/.exec(path) ?? []
    if (kind && shows[id]) return answer(200, kind === "Seasons" ? shows[id].seasons : shows[id].episodes)
    if (/^\/Users\/[^/]+\/PlayedItems\/[^/]+$/.test(path)) return answer(200, {})
    return answer(404, {})
}) as unknown as HttpFetch

const environment = {
    fetch: httpFetch,
    secret: async (name: string) => secrets.get(name) ?? null,
    keepSecret: async (name: string, value: string | null) => void (value === null ? secrets.delete(name) : secrets.set(name, value)),
    database: async () => database ??= await openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => Date.UTC(2026, 10, 28)),
    now: () => Date.UTC(2026, 10, 28),
    pause: async () => {},
    unasked: (_what: string, work: () => Promise<unknown>) => {
        const running = work()
        background.push(running)
        return running
    },
} as unknown as CoreEnvironment

async function signIn(kind: string, url = HOST, password = PASSWORD): Promise<Json> {
    const matched = matchCoreRoute("POST", "/api/v1/mediaserver/login")!
    return await matched.route.answer({ path: matched.path, query: null, body: { kind, url, username: "tester", password } }, environment) as Json
}

const session = (): JellyfinSession => ({
    serverId: emby.info.Id, url: HOST, userId: USER, token: TOKEN, identity: { device: "Pixel", deviceId: "dev-e", version: "4.5.0", dialect: "emby" },
})

beforeEach(() => {
    forgetDatabases()
    forgetServerSource()
    database = null
    product = emby.info.ProductName
    missing = false
    calls = []
    background = []
    secrets.clear()
})

afterEach(async () => {
    await Promise.all(background.map(work => work.catch(() => undefined)))
})

describe("an Emby server (emby.invented.json)", () => {
    it("signs in under /emby with X-Emby-Authorization and keeps the kind", async () => {
        const status = await signIn("emby")
        expect(status).toMatchObject({ signedIn: true, serverName: "Emby Testserver", username: "tester" })
        expect(JSON.stringify(status)).not.toContain(TOKEN)
        // the sign-in starts a read of the library in the background: the first two calls are the sign-in
        expect(calls.slice(0, 2).map(call => call.url)).toEqual([`${BASE}/System/Info/Public`, `${BASE}/Users/AuthenticateByName`])
        for (const call of calls.slice(0, 2)) {
            expect(call.headers.Authorization).toBeUndefined()
            expect(call.headers["X-Emby-Authorization"]).toMatch(/^Emby Client="[^"]+", Device="[^"]+", DeviceId="[^"]+", Version="[^"]+"$/)
        }
        expect((await serverSettingsOf(environment)).kind).toBe("emby")
    })

    it("does not double /emby when the address already ends with it", async () => {
        await signIn("emby", `${HOST}/emby`)
        expect(calls.every(call => call.url.startsWith(`${BASE}/`) && !call.url.includes("/emby/emby"))).toBe(true)
    })

    it("reads the series through /Users/{userId}/Items with the token in X-Emby-Token and the user in the header", async () => {
        await signIn("emby")
        calls = []
        const shows = await refreshServerLibrary(environment)
        expect(shows.length).toBe(1)
        const items = calls.find(call => call.url.startsWith(`${BASE}/Users/${USER}/Items?`))
        expect(items).toBeDefined()
        const query = new URL(items!.url).searchParams
        expect(query.get("Recursive")).toBe("true")
        expect(query.get("IncludeItemTypes")).toBe("Series,Movie")
        expect(query.get("Fields")).toBe("ProviderIds,Path,MediaSources")
        for (const call of calls) {
            expect(call.url).not.toContain(TOKEN)
            expect(call.headers["X-Emby-Token"]).toBe(TOKEN)
            expect(call.headers["X-Emby-Authorization"]).toContain(`UserId="${USER}"`)
            expect(call.headers.Authorization).toBeUndefined()
        }
    })

    it("streams and loads subtitles under /emby, the token only in the headers", () => {
        const address = serverStreamAddress(session(), "1003", "mediasource_1003", "abc")
        expect(address).toBe(`${BASE}/Videos/1003/stream?static=true&mediaSourceId=mediasource_1003&deviceId=dev-e&playSessionId=abc`)
        const source = episodeOfItem(emby.shows["1001"].episodes.Items[0]).mediaSources[0]
        const tracks = serverSubtitleTracks(session(), "1003", source)
        expect(tracks.map(track => track.src)).toEqual([`${BASE}/Videos/1003/mediasource_1003/Subtitles/2/Stream.ass`])
        expect(JSON.stringify(tracks) + address).not.toContain(TOKEN)
        const headers = serverHeaders(session().identity, TOKEN, USER)
        expect(headers).toEqual({
            "X-Emby-Authorization": `Emby UserId="${USER}", Client="Seanime Mobile", Device="Pixel", DeviceId="dev-e", Version="4.5.0"`,
            "X-Emby-Token": TOKEN,
        })
    })

    it("marks an episode watched with POST /Users/{userId}/PlayedItems/{id}, no query", async () => {
        const report = { kind: "stop" as const, episodeId: "1003", mediaSourceId: "mediasource_1003", playSessionId: "abc", positionSeconds: 1400, paused: false, watched: true }
        const played = playbackCalls(report, USER, "emby").find(call => call.path.includes("PlayedItems"))
        expect(played).toEqual({ path: `/Users/${USER}/PlayedItems/1003` })
        expect(playbackCalls(report, USER).some(call => call.path === "/UserPlayedItems/1003")).toBe(true)
        await tellServer(httpFetch, session(), played!.path, played!.body, played!.query)
        expect(calls.at(-1)!.url).toBe(`${BASE}/Users/${USER}/PlayedItems/1003`)
        expect(jellyfinUrl(HOST, "/Sessions/Playing", {}, "emby")).toBe(`${BASE}/Sessions/Playing`)
    })
})

describe("the wrong kind picked", () => {
    it("Emby picked at a Jellyfin server: says to pick Jellyfin, nothing kept", async () => {
        product = "Jellyfin Server"
        await expect(signIn("emby")).rejects.toMatchObject({ status: 422, message: "This is a Jellyfin server. Choose Jellyfin as the server type." })
        expect(calls.some(call => call.url.includes("AuthenticateByName"))).toBe(false)
        expect(secrets.size).toBe(0)
    })

    it("Emby picked, nothing answers under /emby: names Emby and the port", async () => {
        missing = true
        await expect(signIn("emby")).rejects.toMatchObject({ status: 502, message: "No Emby server answered at this address. Use the address with port, 8096 by default." })
    })

    it("Emby picked at a Jellyfin server without /emby: the plain public info says Jellyfin (C-F7)", async () => {
        missing = true
        product = "Jellyfin Server"
        await expect(signIn("emby")).rejects.toMatchObject({ status: 422, message: "This is a Jellyfin server. Choose Jellyfin as the server type." })
        expect(calls.map(call => call.url)).toEqual([`${BASE}/System/Info/Public`, `${HOST}/System/Info/Public`])
        expect(secrets.size).toBe(0)
    })

    it("Jellyfin picked at an Emby server that refuses the Jellyfin sign-in: says to pick Emby, no token or password in the words", async () => {
        const failure = await signIn("jellyfin").then(() => null, (error: Error & { status: number }) => error)
        expect(failure).toMatchObject({ status: 422, message: "This looks like an Emby server. Choose Emby as the server type." })
        expect(failure!.message).not.toContain(PASSWORD)
        expect(failure!.message).not.toContain(TOKEN)
        expect(calls.map(call => call.url)).toEqual([`${HOST}/System/Info/Public`, `${HOST}/Users/AuthenticateByName`])
    })

    it("Emby with a wrong password keeps the plain words", async () => {
        await expect(signIn("emby", HOST, "wrong")).rejects.toMatchObject({ status: 422, message: "Wrong username or password" })
    })
})
