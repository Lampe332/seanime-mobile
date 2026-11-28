// geschrieben nach: plex.invented.json (von Hand gebaut, erfunden, nach plex.tv /api/v2 und der Plex Media Server API https://developer.plex.tv/pms/); Seanime_Medienserver_Metadaten_Plan.md §3 Plex und §8. Plex und plex.tv sind hier Test-Doubles, keine Anfrage verlässt den Test

import { afterEach, describe, expect, it, vi } from "vitest"
import type { HttpFetch } from "../anilist/client"
import type { ServerSession } from "../mediaserver/server"
import { chooseConnection, checkPin, connectionOrder, createPin, listServers, plexAccount } from "./auth"
import { type PlexIdentity, PlexFailure, askPlex, plexHeaders } from "./client"
import { listPlexShows, listSections, providerIdsOfGuids } from "./library"
import invented from "./plex.invented.json"

const identity: PlexIdentity = { device: "Pixel 8", deviceId: "dev-plex-1", version: "1.2.3" }
const SERVER = "https://remote-a.plex.example:32400"
const session: ServerSession = { serverId: "srv-plex-a", url: SERVER, userId: "9001", token: "tok-plex-server-a", identity }
const NOW = Date.parse("2026-11-28T12:05:00Z")
const SECRETS = ["tok-plex-account-invented", "tok-plex-server-a", "tok-plex-server-b"]

type Call = { url: string, method?: string, headers: Record<string, string> }
type Answer = { status?: number, body?: unknown } | "hang" | "refuse"

/** A double that answers by address and notes every call; anything it does not know answers 404 */
function double(route: (url: URL, call: Call) => Answer | undefined, calls: Call[] = []): HttpFetch {
    return async (url, init) => {
        const call = { url, method: init.method, headers: init.headers ?? {} }
        calls.push(call)
        const answer = route(new URL(url), call) ?? { status: 404 }
        if (answer === "hang") return new Promise(() => {})
        if (answer === "refuse") throw new TypeError(`Network request failed: ${url}`)
        return { status: answer.status ?? 200, headers: { get: () => null }, text: async () => (answer.body === undefined ? "" : JSON.stringify(answer.body)) }
    }
}

/** The invented server: sections, pages of series, seasons, episodes */
function plexServer(calls: Call[], all: Record<string, unknown> = invented.all): HttpFetch {
    return double(url => {
        const path = url.pathname
        if (path === "/library/sections") return { body: invented.sections }
        const section = /^\/library\/sections\/(\d+)\/all$/.exec(path)
        if (section && all[section[1]]) return { body: all[section[1]] }
        const item = /^\/library\/metadata\/(\d+)\/(children|allLeaves)$/.exec(path)
        const answers = item && (invented[item[2] as "children" | "allLeaves"] as Record<string, unknown>)[item[1]]
        if (item) return { body: answers ?? { MediaContainer: { size: 0 } } }
        return undefined
    }, calls)
}

const environment = (fetch: HttpFetch) => ({ fetch, now: () => NOW, pause: async () => {} })
const noSecretIn = (calls: Call[]) => {
    for (const call of calls) for (const secret of SECRETS) expect(call.url).not.toContain(secret)
}

afterEach(() => {
    vi.useRealTimers()
})

describe("plex client", () => {
    it("sends the Plex header lines, the token only once known", () => {
        expect(plexHeaders(identity)).toEqual({
            "X-Plex-Product": "Seanime Mobile", "X-Plex-Version": "1.2.3", "X-Plex-Client-Identifier": "dev-plex-1", "X-Plex-Platform": "Android",
            "X-Plex-Device": "Pixel 8", "X-Plex-Device-Name": "Pixel 8", Accept: "application/json",
        })
        expect(plexHeaders(identity, "tok")["X-Plex-Token"]).toBe("tok")
    })

    it("fails with the status, never with the address or the token", async () => {
        const refused = askPlex(double(() => ({ status: 401 })), `${SERVER}/library/sections`, identity, { token: "tok-plex-server-a" })
        await expect(refused).rejects.toMatchObject({ name: "PlexFailure", status: 401, message: "Plex answered 401" })
        const offline = await askPlex(double(() => "refuse"), `${SERVER}/library/sections?X-Plex-Token=leak`, identity, { token: "tok-plex-server-a" }).catch((error: PlexFailure) => error)
        expect(offline).toBeInstanceOf(PlexFailure)
        expect((offline as PlexFailure).message).not.toMatch(/plex\.example|tok-|leak/)
        await expect(askPlex(double(() => ({ body: undefined })), SERVER, identity)).resolves.toBeNull()
    })
})

describe("plex sign-in", () => {
    it("creates a PIN and the page that confirms it", async () => {
        const calls: Call[] = []
        const pin = await createPin(double(url => (url.pathname === "/api/v2/pins" ? { status: 201, body: invented.pin } : undefined), calls), identity)
        expect(calls[0]).toMatchObject({ url: "https://plex.tv/api/v2/pins?strong=true", method: "POST" })
        expect(calls[0].headers["X-Plex-Client-Identifier"]).toBe("dev-plex-1")
        expect(calls[0].headers["X-Plex-Token"]).toBeUndefined()
        expect(pin).toEqual({
            id: 4711, code: "q7wz3k9d", expiresAt: Date.parse("2026-11-28T12:30:00Z"),
            authUrl: "https://app.plex.tv/auth#?clientID=dev-plex-1&code=q7wz3k9d&context%5Bdevice%5D%5Bproduct%5D=Seanime%20Mobile",
        })
    })

    it("checks a PIN: waiting, token there, expired by time or unknown to plex.tv", async () => {
        const pinAnswer = (body: unknown, status = 200) => double(url => (url.pathname === "/api/v2/pins/4711" ? { status, body } : undefined))
        await expect(checkPin(pinAnswer(invented.pin), identity, 4711, NOW)).resolves.toEqual({ state: "waiting" })
        await expect(checkPin(pinAnswer(invented.pinConfirmed), identity, 4711, NOW)).resolves.toEqual({ state: "token", token: "tok-plex-account-invented" })
        await expect(checkPin(pinAnswer(invented.pin), identity, 4711, Date.parse("2026-11-28T12:31:00Z"))).resolves.toEqual({ state: "expired" })
        await expect(checkPin(pinAnswer({ errors: [{ code: 1020 }] }, 404), identity, 4711, NOW)).resolves.toEqual({ state: "expired" })
        await expect(checkPin(pinAnswer(null, 500), identity, 4711, NOW)).rejects.toMatchObject({ status: 500 })
    })

    it("reads the account and its two servers, not the other devices", async () => {
        const calls: Call[] = []
        const fetch = double(url => {
            if (url.host === "clients.plex.tv" && url.pathname === "/api/v2/resources") return { body: invented.resources }
            if (url.host === "plex.tv" && url.pathname === "/api/v2/user") return { body: invented.user }
            return undefined
        }, calls)
        await expect(plexAccount(fetch, identity, "tok-plex-account-invented")).resolves.toEqual({ id: "9001", username: "tester" })
        const servers = await listServers(fetch, identity, "tok-plex-account-invented")
        expect(calls[1].url).toBe("https://clients.plex.tv/api/v2/resources?includeHttps=1&includeRelay=1")
        expect(calls.every(call => call.headers["X-Plex-Token"] === "tok-plex-account-invented")).toBe(true)
        noSecretIn(calls)
        expect(servers.map(server => [server.id, server.name, server.accessToken])).toEqual([["srv-plex-a", "Wohnzimmer", "tok-plex-server-a"], ["srv-plex-b", "Büro", "tok-plex-server-b"]])
        expect(servers[1].connections[0].uri).toBe("https://remote-b.plex.example:32400")
        expect(connectionOrder(servers[0].connections).map(connection => connection.uri)).toEqual([
            "http://192.168.1.20:32400", "https://remote-a.plex.example:32400", "https://relay.plex.example:8443",
        ])
    })

    it("chooses the remote connection when the local one does not answer within 5 s, and never tries the relay", async () => {
        vi.useFakeTimers()
        const calls: Call[] = []
        const fetch = double(url => {
            if (url.pathname !== "/identity") return undefined
            if (url.host === "192.168.1.20:32400") return "hang"
            return { body: invented.identity }
        }, calls)
        const servers = await listServers(double(() => ({ body: invented.resources })), identity, "tok-plex-account-invented")
        const chosen = chooseConnection(fetch, identity, servers[0])
        await vi.advanceTimersByTimeAsync(4_999)
        expect(calls).toHaveLength(1)
        await vi.advanceTimersByTimeAsync(1)
        await expect(chosen).resolves.toBe("https://remote-a.plex.example:32400")
        expect(calls.map(call => call.url)).toEqual(["http://192.168.1.20:32400/identity", "https://remote-a.plex.example:32400/identity"])
        expect(calls.every(call => call.headers["X-Plex-Token"] === "tok-plex-server-a")).toBe(true)
        noSecretIn(calls)
    })

    it("fails when no connection answers, naming the server but no address or token", async () => {
        const servers = await listServers(double(() => ({ body: invented.resources })), identity, "tok-plex-account-invented")
        const error = await chooseConnection(double(() => "refuse"), identity, servers[0]).catch(failure => failure)
        expect(error).toMatchObject({ name: "PlexFailure", status: 0, message: 'no connection of the Plex server "Wohnzimmer" answered' })
    })
})

describe("plex library", () => {
    it("turns Guids and the old HAMA agent into provider ids", () => {
        expect(providerIdsOfGuids({ type: "show", Guid: [{ id: "tvdb://920001" }, { id: "tmdb://820001" }, { id: "imdb://tt9200010" }, { id: "plex://x" }] }))
            .toEqual({ Tvdb: "920001", Tmdb: "820001", Imdb: "tt9200010" })
        expect(providerIdsOfGuids({ type: "show", guid: "com.plexapp.agents.hama://anidb-17002?lang=en" })).toEqual({ AniDB: "17002" })
        expect(providerIdsOfGuids({ type: "show", guid: "com.plexapp.agents.hama://tvdb2-81797/1?lang=en" })).toEqual({ Tvdb: "81797" })
        expect(providerIdsOfGuids({ type: "show", guid: "com.plexapp.agents.thetvdb://81797?lang=en" })).toEqual({ Tvdb: "81797" })
        expect(providerIdsOfGuids({ type: "episode", guid: "com.plexapp.agents.hama://anidb-17002/1/1?lang=en" })).toEqual({})
    })

    it("reads show and movie sections into the shared form, the token only in a header line", async () => {
        const calls: Call[] = []
        const fetch = plexServer(calls)
        expect(await listSections(fetch, session)).toEqual([{ key: "1", type: "show", title: "Anime" }, { key: "2", type: "movie", title: "Filme" }])
        const shows = await listPlexShows(session, environment(fetch))
        expect(shows.map(show => [show.series.id, show.series.type, show.series.name, show.series.year])).toEqual([
            ["100", "Series", "Nebelküste", 2021], ["200", "Series", "Sternenfeld", 2019], ["300", "Movie", "Nebelküste – Der Film", 2023],
        ])
        const [nebel, stern, movie] = shows
        expect(nebel.series).toMatchObject({ serverId: "srv-plex-a", providerIds: { Tvdb: "920001", Tmdb: "820001", Imdb: "tt9200010" }, path: "/media/anime/Nebelkueste" })
        expect(stern.series.providerIds).toEqual({ AniDB: "17002" })
        expect(nebel.seasons).toEqual([
            { id: "101", seriesId: "100", index: 0, name: "Specials", year: 2021, providerIds: {} },
            { id: "102", seriesId: "100", index: 1, name: "Staffel 1", year: 2021, providerIds: { Tvdb: "930001" } },
        ])
        expect(nebel.episodes.map(episode => [episode.id, episode.seriesId, episode.seasonId, episode.season, episode.index, episode.name])).toEqual([
            ["1021", "100", "102", 1, 1, "Ankunft"], ["1022", "100", "102", 1, 2, "Nebel"],
        ])
        const [source] = nebel.episodes[0].mediaSources
        expect(source.id).toBe("5101")
        expect(source.container).toBe("mkv")
        expect(source.streams.filter(stream => stream.type === "Subtitle")).toEqual([
            { index: 2, type: "Subtitle", codec: "ass", language: "de", title: "Deutsch (ASS Eingebettet)", isExternal: false, isText: true, isDefault: false },
            { index: 64, type: "Subtitle", codec: "srt", language: "eng", title: "English (SRT External)", isExternal: true, isText: true, isDefault: false },
            { index: 3, type: "Subtitle", codec: "pgs", language: "eng", title: "English (PGS)", isExternal: false, isText: false, isDefault: false },
        ])
        expect(nebel.episodes[1].mediaSources).toEqual([{ id: "5201", container: "mkv", streams: [] }])
        expect(stern.episodes[0]).toMatchObject({ id: "2011", season: 1, index: 1, providerIds: {}, mediaSources: [{ id: "7101", container: "avi" }] })
        expect(movie.episodes).toEqual([{ id: "300", seriesId: "300", seasonId: "", season: 1, index: 1, name: "Nebelküste – Der Film", providerIds: {}, mediaSources: [{ id: "3101", container: "mp4", streams: [] }] }])
        expect(calls.some(call => call.url.includes("/library/sections/3/"))).toBe(false)
        expect(calls.find(call => call.url.includes("/library/sections/1/all"))?.url).toBe(`${SERVER}/library/sections/1/all?type=2&includeGuids=1`)
        expect(calls.every(call => call.headers["X-Plex-Token"] === "tok-plex-server-a")).toBe(true)
        noSecretIn(calls)
    })

    it("reads a section of more than 200 series page by page", async () => {
        const calls: Call[] = []
        const series = Array.from({ length: 450 }, (_, at) => ({ ratingKey: String(1000 + at), type: "show", title: `Serie ${at}`, Guid: [{ id: `tvdb://${5000 + at}` }] }))
        const fetch = double((url, call) => {
            if (url.pathname === "/library/sections") return { body: { MediaContainer: { Directory: [{ key: "1", type: "show", title: "Anime" }] } } }
            if (url.pathname === "/library/sections/1/all") {
                const start = Number(call.headers["X-Plex-Container-Start"])
                const size = Number(call.headers["X-Plex-Container-Size"])
                return { body: { MediaContainer: { offset: start, totalSize: series.length, Metadata: series.slice(start, start + size) } } }
            }
            if (/^\/library\/metadata\/\d+\/(children|allLeaves)$/.test(url.pathname)) return { body: { MediaContainer: { size: 0 } } }
            return undefined
        }, calls)
        const shows = await listPlexShows(session, environment(fetch))
        expect(shows).toHaveLength(450)
        expect(shows[449].series).toMatchObject({ id: "1449", providerIds: { Tvdb: "5449" } })
        const pages = calls.filter(call => call.url.includes("/library/sections/1/all"))
        expect(pages.map(call => [call.headers["X-Plex-Container-Start"], call.headers["X-Plex-Container-Size"]])).toEqual([["0", "200"], ["200", "200"], ["400", "200"]])
    })
})
