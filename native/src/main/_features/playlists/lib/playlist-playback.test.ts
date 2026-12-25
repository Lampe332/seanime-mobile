import type { Anime_Playlist, Anime_PlaylistEpisode } from "@/api/types"
import { playlistFileMethod, playlistNeighbours, playlistSourceText, playlistStart } from "@/main/_features/playlists/lib/playlist-playback"
import { describe, expect, it } from "vitest"

const item = (episodeNumber: number, watchType = "torrent", more: object = {}) => ({
    watchType,
    episode: { episodeNumber, aniDBEpisode: String(episodeNumber), baseAnime: { id: 7 }, ...more },
}) as unknown as Anime_PlaylistEpisode

describe("playlistNeighbours", () => {
    const episodes = [item(1), item(2), item(3)]
    const playlist = { dbId: 1, name: "List", episodes } as Anime_Playlist

    it("finds both sides of the running episode", () => {
        expect(playlistNeighbours(playlist, item(2))).toEqual({ next: episodes[2], previous: episodes[0] })
        expect(playlistNeighbours(playlist, item(1)).previous).toBeUndefined()
        expect(playlistNeighbours(playlist, item(3)).next).toBeUndefined()
    })
    it("goes on with the first when the running one is not in the list", () => {
        expect(playlistNeighbours(playlist, null)).toEqual({ next: episodes[0], previous: undefined })
        expect(playlistNeighbours(null, null)).toEqual({ next: undefined, previous: undefined })
    })
})

describe("playlistFileMethod", () => {
    it("prefers the app's player, then transcoding", () => {
        expect(playlistFileMethod("external", { builtIn: true, mediastream: true })).toBe("nativePlayer")
        expect(playlistFileMethod("external", { builtIn: false, mediastream: true })).toBe("transcode")
        expect(playlistFileMethod("external", { builtIn: false, mediastream: false })).toBe("external")
    })
})

describe("playlistStart", () => {
    const manual = { autoSelect: false, autoSelectFile: true }
    const picked = { entry: { mediaId: 7 }, torrent: { name: "Batch", isBatch: true } } as never
    const start = (ep: Anime_PlaylistEpisode, over: object = {}) =>
        playlistStart(ep, { torrent: manual, debrid: manual, picked: null, ...over })
    const params = { mediaId: 7, episodeNumber: 2, aniDBEpisode: "2" }

    it("plays files, shared ones too, and names a missing one", () => {
        const file = { localFile: { path: "/a.mkv" } }
        const local = item(2, "localfile", file)
        expect(start(local)).toEqual({ how: "file", file: { path: "/a.mkv", mediaId: 7, episode: local.episode } })
        expect(start(item(2, "nakama", file)).how).toBe("file")
        expect(start(item(2, "localfile"))).toEqual({ how: "none" })
    })
    it("lets the core pick when that is set", () => {
        const auto = { autoSelect: true, autoSelectFile: true }
        expect(start(item(2), { torrent: auto, picked })).toEqual({ how: "auto", source: "torrent", episode: params })
        expect(start(item(2, "debrid"), { debrid: auto })).toEqual({ how: "auto", source: "debrid", episode: params })
    })
    it("stays in the batch of the same anime", () => {
        expect(start(item(2), { picked })).toMatchObject({ how: "batch", source: "torrent", episode: params, picked })
        expect(start(item(2, "debrid"), { picked })).toMatchObject({ how: "batch", source: "debrid" })
        expect(start(item(2, "torrent", { baseAnime: { id: 8 } }), { picked }).how).toBe("sheet")
    })
    it("opens the sheet otherwise", () => {
        const byTorrent = item(2)
        expect(start(byTorrent)).toEqual({ how: "sheet", episodeNumber: 2, episode: byTorrent.episode, selection: "torrentstream-select" })
        const byHand = { autoSelect: false, autoSelectFile: false }
        expect(start(item(2, "debrid"), { debrid: byHand, picked })).toMatchObject({ selection: "debridstream-select-file" })
    })
    it("sends online episodes to their page and refuses the unknown", () => {
        expect(start(item(2, "online"))).toEqual({ how: "online", href: "/entry?id=7&tab=onlinestream&episode=2" })
        expect(start(item(2, ""))).toEqual({ how: "none" })
    })
})

describe("playlistSourceText", () => {
    it("names the stream or the file", () => {
        const t = (en: string) => en
        expect(playlistSourceText(item(1, "debrid"), t)).toBe("Debrid streaming")
        expect(playlistSourceText(item(1, "localfile", { localFile: { name: "a.mkv" } }), t)).toBe("a.mkv")
        expect(playlistSourceText(item(1, ""), t)).toBe("")
    })
})
