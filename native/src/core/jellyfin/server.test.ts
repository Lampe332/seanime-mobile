import { afterEach, describe, expect, it, vi } from "vitest"
import type { HttpFetch } from "../anilist/client"
import { type JellyfinSeries, type JellyfinSession, JellyfinFailure, listEpisodes, seriesOf } from "./client"
import type { ServerShow } from "./match"
import { movieShow, readEachShow } from "./server"

/* The reading of a whole server with made-up series: what one slow series does to the others, and a film's file. */

const seriesNamed = (id: string): JellyfinSeries => seriesOf("made-server", { Id: id, Type: "Series", Name: id })
const show = (series: JellyfinSeries): ServerShow => ({ series, seasons: [], episodes: [] })
const timedOut = () => new JellyfinFailure("Jellyfin did not answer in time", 0, true)

describe("reading each series", () => {
    it("goes on without the one series that takes too long, which stays as it was kept", async () => {
        const all = ["a", "slow", "b", "new-slow", "c", "d"].map(seriesNamed)
        const before = show(seriesNamed("slow"))
        const shows = await readEachShow(all, new Map([["slow", before]]), async item => {
            if (item.id.includes("slow")) throw timedOut()
            return show(item)
        })
        expect([...shows.keys()].sort()).toEqual(["a", "b", "c", "d", "slow"])
        expect(shows.get("slow")).toBe(before)
    })

    it("ends when nothing answers any more, and at once when the server cannot be reached", async () => {
        const all = Array.from({ length: 40 }, (_unused, index) => seriesNamed(`s${index}`))
        const silent = vi.fn(async () => Promise.reject(timedOut()))
        await expect(readEachShow(all, new Map(), silent)).rejects.toThrow("in time")
        expect(silent.mock.calls.length).toBeLessThan(10)
        const gone = vi.fn(async () => Promise.reject(new JellyfinFailure("Network request failed", 0)))
        await expect(readEachShow(all, new Map(), gone)).rejects.toThrow("Network request failed")
        expect(gone.mock.calls.length).toBeLessThanOrEqual(4)
    })
})

describe("a series with a thousand episodes", () => {
    afterEach(() => void vi.useRealTimers())

    it("has more time than the usual ten seconds", async () => {
        vi.useFakeTimers()
        const session: JellyfinSession = { serverId: "made-server", url: "https://made.example", userId: "u", token: "t", identity: { device: "d", deviceId: "i", version: "1" } }
        const slowly = (() => new Promise(resolve => setTimeout(() => resolve({
            status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ Items: [{ Id: "e1", SeriesId: "long", IndexNumber: 1 }] }),
        }), 20_000))) as unknown as HttpFetch
        const read = listEpisodes(slowly, session, "long").then(items => items.length, (error: Error) => error.message)
        await vi.advanceTimersByTimeAsync(20_000)
        expect(await read).toBe(1)
    })
})

describe("a film", () => {
    it("keeps its file, so that its container and its subtitles are known", () => {
        const film = seriesOf("made-server", {
            Id: "film", Type: "Movie", Name: "Made Film",
            MediaSources: [{ Id: "m1", Container: "mkv", MediaStreams: [{ Index: 2, Type: "Subtitle", Codec: "ass", IsExternal: true, IsTextSubtitleStream: true }] }],
        })
        const [episode] = movieShow(film).episodes
        expect(episode.mediaSources.map(source => [source.id, source.container, source.streams.length])).toEqual([["m1", "mkv", 1]])
    })
})
