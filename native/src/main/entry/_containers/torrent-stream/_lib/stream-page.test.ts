import type { Anime_Entry, Anime_Episode, Torrentstream_BatchHistoryResponse } from "@/api/types"
import { nextStreamEpisode, torrentBatchStreamOf } from "@/main/entry/_containers/torrent-stream/_lib/stream-page"
import { describe, expect, it } from "vitest"

const episode = (episodeNumber: number, aniDBEpisode?: string) => ({ episodeNumber, aniDBEpisode }) as Anime_Episode
const entry = { mediaId: 7 } as Anime_Entry

describe("nextStreamEpisode", () => {
    const allEpisodes = [episode(1, "1"), episode(2, "2"), episode(3)]
    const after = (e: Anime_Episode, list: Anime_Episode[] | undefined = allEpisodes) =>
        nextStreamEpisode({ episode: e, allEpisodes: list, entry, type: "torrentstream" })

    it("names the episode after this one", () => {
        expect(after(allEpisodes[0])).toEqual({ allEpisodes, entry, episodeNumber: 2, aniDBEpisode: "2", type: "torrentstream" })
    })
    it("clears when the next one is missing or cannot be streamed", () => {
        expect(after(allEpisodes[1])).toBeNull()
        expect(after(episode(9, "9"))).toBeNull()
    })
    it("leaves things alone without an aniDB episode or a list", () => {
        expect(after(episode(1))).toBeUndefined()
        expect(nextStreamEpisode({ episode: allEpisodes[0], allEpisodes: undefined, entry, type: "torrentstream" })).toBeUndefined()
    })
})

describe("torrentBatchStreamOf", () => {
    const torrent = { name: "Batch", isBatch: true }
    const files = {
        current: 0,
        currentEpisodeNumber: 1,
        currentAniDBEpisode: "1",
        files: [{ index: 0, episodeNumber: 1 }, { index: 4, episodeNumber: 2 }],
    }
    const batch = { torrent, batchEpisodeFiles: files } as unknown as Torrentstream_BatchHistoryResponse
    const of = (over: Partial<Parameters<typeof torrentBatchStreamOf>[0]>) =>
        torrentBatchStreamOf({ batch, episodeNumber: 2, aniDBEpisode: "2", autoSelectFile: false, ...over })

    it("leaves the file to the core", () => {
        expect(of({ autoSelectFile: true })).toEqual({ torrent, chosenFileIndex: undefined, batchEpisodeFiles: undefined })
    })
    it("takes the file of the episode", () => {
        expect(of({})).toMatchObject({ torrent, chosenFileIndex: 4, batchEpisodeFiles: { current: 4, currentEpisodeNumber: 2 } })
    })
    it("asks the user when the batch lacks the episode, its files or is not used", () => {
        expect(of({ episodeNumber: 9, aniDBEpisode: "9" })).toBeNull()
        expect(of({ batch: { torrent } as unknown as Torrentstream_BatchHistoryResponse })).toBeNull()
        expect(of({ batch: undefined })).toBeNull()
    })
})
