// geschrieben nach: plex.test.ts (Double, Sitzung) und Seanime_Medienserver_Metadaten_Plan.md §3 Plex "Abspielen"/"Fortschritt" und §8. Der Plex-Server ist ein Test-Double, keine Anfrage verlässt den Test

import { describe, expect, it } from "vitest"
import type { HttpFetch } from "../anilist/client"
import type { JellyfinEpisode } from "../jellyfin/client"
import type { PlaybackReport } from "../jellyfin/playback"
import type { ServerSession } from "../mediaserver/server"
import type { PlexIdentity } from "./client"
import { plexReportCalls, plexServer } from "./server"

const identity: PlexIdentity = { device: "Pixel 8", deviceId: "dev-plex-1", version: "1.2.3" }
const SERVER = "https://remote-a.plex.example:32400"
const TOKEN = "tok-plex-server-a"
const session: ServerSession = { serverId: "srv-plex-a", url: SERVER, userId: "9001", token: TOKEN, identity }
const NOW = Date.parse("2026-11-28T12:05:00Z")

type Call = { url: string, method?: string, headers: Record<string, string> }

const EPISODE = {
    MediaContainer: {
        size: 1,
        Metadata: [{
            ratingKey: "301", type: "episode", duration: 1_440_000,
            Media: [{
                container: "mkv", duration: 1_440_000,
                Part: [
                    { id: 9000, key: "/library/parts/9000/1700000000/other.mkv", container: "mkv" },
                    {
                        id: 9001, key: "/library/parts/9001/1700000000/file.mkv", container: "mkv",
                        Stream: [
                            { id: 1, streamType: 1, codec: "h264" },
                            { id: 77, index: 3, streamType: 3, key: "/library/streams/77", codec: "srt", languageTag: "de", displayTitle: "Deutsch (SRT)" },
                            { id: 78, index: 4, streamType: 3, codec: "pgs", languageTag: "en" },
                        ],
                    },
                ],
            }],
        }],
    },
}

/** The invented server: the episode's metadata; timeline and scrobble answer with `reportStatus` and no JSON */
function server(calls: Call[], reportStatus = 200): HttpFetch {
    return async (url, init) => {
        calls.push({ url, method: init.method, headers: init.headers ?? {} })
        const path = new URL(url).pathname
        const json = (status: number, body: unknown) => ({ status, headers: { get: () => null }, text: async () => JSON.stringify(body) })
        if (path === "/library/metadata/301") return json(200, EPISODE)
        if (path === "/:/timeline" || path === "/:/scrobble") return { status: reportStatus, headers: { get: () => null }, text: async () => "<?xml version=\"1.0\"?><Response code=\"200\"/>" }
        return json(404, {})
    }
}

const environment = (fetch: HttpFetch) => ({ fetch, now: () => NOW, pause: async () => {} })
const episode = (mediaSourceId: string) => ({ id: "301", mediaSources: mediaSourceId ? [{ id: mediaSourceId }] : [] }) as unknown as JellyfinEpisode
const report = (kind: PlaybackReport["kind"], positionSeconds: number, more: Partial<PlaybackReport> = {}): PlaybackReport => ({
    kind, episodeId: "301", mediaSourceId: "9001", playSessionId: "a1b2c3d4e5f60718293a4b5c6d7e8f90", positionSeconds, paused: false, watched: false, ...more,
})

describe("plex playing", () => {
    it("plays the kept part as it is; the token is only in the header lines, never in an address", async () => {
        const calls: Call[] = []
        const file = await plexServer(session, environment(server(calls))).playable(episode("9001"))
        expect(file.streamUrl).toBe(`${SERVER}/library/parts/9001/1700000000/file.mkv`)
        expect(file.streamUrl).not.toContain(TOKEN)
        expect(file.streamUrl).not.toContain("X-Plex-Token")
        expect(file.requestHeaders?.["X-Plex-Token"]).toBe(TOKEN)
        expect(file.mediaSourceId).toBe("9001")
        expect(file.playSessionId).toMatch(/^[0-9a-f]{32}$/)
        expect(file.container).toBe("mkv")
        expect(file.subtitleTracks).toEqual([{ index: 3, src: `${SERVER}/library/streams/77`, label: "Deutsch (SRT)", language: "de", type: "srt", default: false }])
        for (const track of file.subtitleTracks ?? []) expect(track.src).not.toContain(TOKEN)
        for (const call of calls) expect(call.url).not.toContain(TOKEN)
        expect(calls[0].headers["X-Plex-Token"]).toBe(TOKEN)
    })

    it("takes the first part when the kept one is gone", async () => {
        const file = await plexServer(session, environment(server([]))).playable(episode("missing"))
        expect(file.streamUrl).toBe(`${SERVER}/library/parts/9000/1700000000/other.mkv`)
        expect(file.subtitleTracks).toEqual([])
    })
})

describe("plex reporting", () => {
    it("sends the timeline in ms: playing, paused, stopped", () => {
        expect(plexReportCalls(report("progress", 754.4), 1_440_000)).toEqual([{
            method: "POST", path: "/:/timeline",
            query: { ratingKey: "301", key: "/library/metadata/301", state: "playing", time: 754_400, duration: 1_440_000 },
        }])
        expect(plexReportCalls(report("start", 0, { paused: true }), 1_440_000)[0].query).toMatchObject({ state: "paused", time: 0 })
        expect(plexReportCalls(report("stop", 1200.0004), 0)).toEqual([{
            method: "POST", path: "/:/timeline", query: { ratingKey: "301", key: "/library/metadata/301", state: "stopped", time: 1_200_000, duration: undefined },
        }])
    })

    it("scrobbles when the episode is watched, not before", () => {
        const scrobble = { method: "GET", path: "/:/scrobble", query: { key: "301", identifier: "com.plexapp.plugins.library" } }
        expect(plexReportCalls(report("watched", 1400), 1_440_000)).toEqual([scrobble])
        const stop = plexReportCalls(report("stop", 1400, { watched: true }), 1_440_000)
        expect(stop.map(call => call.path)).toEqual(["/:/timeline", "/:/scrobble"])
        expect(stop[1]).toEqual(scrobble)
        expect(plexReportCalls(report("progress", 1400), 1_440_000).some(call => call.path === "/:/scrobble")).toBe(false)
    })

    it("reports to the server with the session header, the length asked once, the token never in the address", async () => {
        const calls: Call[] = []
        const plex = plexServer({ ...session, serverId: "srv-plex-report" }, environment(server(calls)))
        expect(await plex.report(report("progress", 12.5))).toBe(true)
        expect(await plex.report(report("progress", 42))).toBe(true)
        expect(await plex.report(report("watched", 1400))).toBe(true)
        expect(calls.map(call => new URL(call.url).pathname)).toEqual(["/library/metadata/301", "/:/timeline", "/:/timeline", "/:/scrobble"])
        const first = new URL(calls[1].url)
        expect(calls[1].method).toBe("POST")
        expect(Object.fromEntries(first.searchParams)).toEqual({ ratingKey: "301", key: "/library/metadata/301", state: "playing", time: "12500", duration: "1440000" })
        expect(new URL(calls[2].url).searchParams.get("time")).toBe("42000")
        expect(calls[3].method ?? "GET").toBe("GET")
        expect(Object.fromEntries(new URL(calls[3].url).searchParams)).toEqual({ key: "301", identifier: "com.plexapp.plugins.library" })
        for (const call of calls.slice(1)) {
            expect(call.headers["X-Plex-Session-Identifier"]).toBe("a1b2c3d4e5f60718293a4b5c6d7e8f90")
            expect(call.headers["X-Plex-Token"]).toBe(TOKEN)
        }
        for (const call of calls) expect(call.url).not.toContain(TOKEN)
    })

    it("says false when the server turns a report away", async () => {
        const plex = plexServer({ ...session, serverId: "srv-plex-refused" }, environment(server([], 500)))
        expect(await plex.report(report("stop", 300, { watched: true }))).toBe(false)
    })
})
