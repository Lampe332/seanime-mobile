// geschrieben nach: Seanime_Medienserver_Metadaten_Plan.md §3 "Architektur", Lauf M0; Server, Namen und Token sind erfunden

import { describe, expect, it } from "vitest"
import type { HttpFetch } from "../anilist/client"
import { type JellyfinEpisode, type JellyfinSession, serverHeaders } from "../jellyfin/client"
import { serverStreamAddress } from "../jellyfin/source"
import { mediaServerOf } from "./server"

type Json = Record<string, unknown>

const session = (dialect: "jellyfin" | "emby"): JellyfinSession => ({
    serverId: "srv-m0", url: "http://server.example:8096", userId: "user-m0", token: "token-m0",
    identity: { device: "Android", deviceId: "device-m0", version: "1.0", dialect },
})

const episode: JellyfinEpisode = {
    id: "e 1", seriesId: "s1", seasonId: "season1", season: 1, index: 1, name: "One", providerIds: {},
    mediaSources: [{ id: "m/1", container: "MKV,webm", streams: [] }],
}

const environment = (calls: { url: string, body?: string }[] = []) => ({
    fetch: (async (url: string, init: { body?: string }) => {
        calls.push({ url, body: init.body })
        return { status: 204, headers: { get: () => null }, text: async () => "" }
    }) as unknown as HttpFetch,
    now: () => 0x1234,
    pause: async () => undefined,
})

describe("mediaServerOf", () => {
    it("serves Jellyfin, Silo and Emby through the Jellyfin client", () => {
        for (const kind of ["jellyfin", "silo", "emby"] as const) {
            const server = mediaServerOf({ kind }, session(kind === "emby" ? "emby" : "jellyfin"), environment())
            expect(server.kind).toBe(kind)
            expect(server.serverId).toBe("srv-m0")
        }
    })

    it("plays an episode from its first source, with the token only in the header", async () => {
        const one = session("jellyfin")
        const played = await mediaServerOf({ kind: "jellyfin" }, one, environment()).playable(episode)
        expect(played.mediaSourceId).toBe("m/1")
        expect(played.container).toBe("mkv")
        expect(played.playSessionId).toMatch(/^1234[0-9a-f]{28}$/)
        expect(played.streamUrl).toBe(serverStreamAddress(one, "e 1", "m/1", played.playSessionId))
        expect(played.streamUrl).not.toContain("token-m0")
        expect(played.requestHeaders).toEqual(serverHeaders(one.identity, "token-m0", "user-m0"))
        expect(played.subtitleTracks).toEqual([])
        const bare = await mediaServerOf({ kind: "silo" }, one, environment()).playable({ ...episode, mediaSources: [] })
        expect(bare.mediaSourceId).toBe("e 1")
        expect(bare.container).toBe("")
    })

    it("reports a watched stop as two calls, Emby's played call under the user", async () => {
        const calls: { url: string, body?: string }[] = []
        const report = { kind: "stop" as const, episodeId: "e1", mediaSourceId: "e1", playSessionId: "p", positionSeconds: 20, paused: false, watched: true }
        expect(await mediaServerOf({ kind: "emby" }, session("emby"), environment(calls)).report(report)).toBe(true)
        expect(calls.map(call => call.url.split("?")[0])).toEqual([
            "http://server.example:8096/emby/Sessions/Playing/Stopped",
            "http://server.example:8096/emby/Users/user-m0/PlayedItems/e1",
        ])
        expect((JSON.parse(calls[0].body ?? "{}") as Json).PositionTicks).toBe(200_000_000)
    })
})
