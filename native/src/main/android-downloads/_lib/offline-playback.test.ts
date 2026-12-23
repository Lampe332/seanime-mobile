import type { MobileOffline_Item } from "@/api/generated/types"
import { describe, expect, it } from "vitest"
import {
    canPlayOffline,
    newerStartSeconds,
    offlinePlayback,
    offlinePlaybackInfo,
    offlinePositionToSave,
    offlineStartSeconds,
    savedEpisodeToPlay,
    watchPositionToSave,
} from "./offline-playback"

const item = (values: Partial<MobileOffline_Item> = {}): MobileOffline_Item => ({
    id: "abc", key: "k", status: "ready", ready: true, mediaId: 9, provider: "p", episode: "4", dubbed: false, quality: "", server: "", audioLanguage: "ja",
    progress: 100, bytes: 1000, position: 0, files: { video: "video.mp4" }, order: 1, title: "Frieren", metadataSaved: true, ...values,
})

describe("offline playback", () => {
    it("names the sound of a saved episode by its language, else Sub or Dub, never by its file", () => {
        const files = { video: "video.mp4", audio: "audio.m4a" }
        expect(offlinePlayback(item({ files }))).toMatchObject({ audioTitle: "ja", audioLanguage: "ja" })
        expect(offlinePlayback(item({ files, audioLanguage: "", dubbed: true }))).toMatchObject({ audioTitle: "Dub", audioLanguage: undefined })
        expect(offlinePlayback(item({ files, audioLanguage: "" }))).toMatchObject({ audioTitle: "Sub", audioLanguage: undefined })
    })

    it("plays only saved episodes with a video file", () => {
        expect(canPlayOffline(item())).toBe(true)
        expect(canPlayOffline(item({ ready: false, status: "downloading" }))).toBe(false)
        expect(canPlayOffline(item({ files: {} }))).toBe(false)
    })

    it("starts at the stored position, also a short one, from the beginning after the end", () => {
        expect(offlineStartSeconds(item({ position: 125000 }))).toBe(125)
        // paused at 0:08 and closed: carries on at 0:08 like OfflineActivity.kt (exo.seekTo(saved)), not at 0:00
        expect(offlineStartSeconds(item({ position: 8300 }))).toBe(8.3)
        expect(offlineStartSeconds(item({ position: 0 }))).toBe(0)
    })

    it("stores 0 after the end so the episode starts over", () => {
        expect(offlinePositionToSave(61.4, false)).toBe(61400)
        expect(offlinePositionToSave(1400, true)).toBe(0)
        expect(offlinePositionToSave(-3, false)).toBe(0)
    })

    it("describes the episode for the player without a server playback", () => {
        const info = offlinePlaybackInfo(item({ coverUrl: "https://cover" }))
        expect(info.id).toBe("offline-abc")
        expect(info.streamType).toBe("url")
        expect(info.media).toMatchObject({ id: 9, title: { userPreferred: "Frieren" }, coverImage: { large: "https://cover" } })
        expect(info.episode).toMatchObject({ progressNumber: 4, episodeNumber: 4, displayTitle: "" })
    })
})

describe("the saved episode instead of the stream", () => {
    const sub = item({ id: "sub", episode: "11" })
    const dub = item({ id: "dub", episode: "11", dubbed: true, audioLanguage: "de" })

    it("without a network always plays the saved file, in the chosen audio when both are there", () => {
        expect(savedEpisodeToPlay([sub, dub], 9, 11, { dubbed: true, online: false })?.id).toBe("dub")
        expect(savedEpisodeToPlay([dub, sub], 9, 11, { dubbed: false, online: false })?.id).toBe("sub")
        expect(savedEpisodeToPlay([sub], 9, 11, { dubbed: true, online: false })?.id).toBe("sub")
    })

    it("with a network plays it only in the audio last chosen for the anime", () => {
        expect(savedEpisodeToPlay([sub, dub], 9, 11, { dubbed: true, online: true })?.id).toBe("dub")
        expect(savedEpisodeToPlay([sub], 9, 11, { dubbed: true, online: true })).toBeUndefined()
        expect(savedEpisodeToPlay([sub], 9, 11, { dubbed: false, online: true })?.id).toBe("sub")
    })

    it("leaves another episode, another anime and an unfinished download to the stream", () => {
        expect(savedEpisodeToPlay([sub], 9, 12, { dubbed: false, online: false })).toBeUndefined()
        expect(savedEpisodeToPlay([sub], 8, 11, { dubbed: false, online: false })).toBeUndefined()
        expect(savedEpisodeToPlay([{ ...sub, ready: false, status: "downloading" }], 9, 11, { dubbed: false, online: false })).toBeUndefined()
    })
})

describe("one position for the download and the stream", () => {
    const at = Date.parse("2026-12-23T10:00:00Z")
    const stream = (values = {}) => ({
        kind: "onlinestream" as const, filepath: "", mediaId: 9, episodeNumber: 4, currentTime: 680, duration: 1420, timeUpdated: "2026-12-23T11:00:00.000Z", ...values,
    })

    it("starts at the newer of the two", () => {
        expect(newerStartSeconds({ ...item({ position: 81_000 }), positionAt: at }, stream())).toBe(680)
        expect(newerStartSeconds({ ...item({ position: 81_000 }), positionAt: at }, stream({ timeUpdated: "2026-12-23T09:00:00.000Z" }))).toBe(81)
        // finished on the device after the stream: from the beginning
        expect(newerStartSeconds({ ...item({ position: 0 }), positionAt: at }, stream({ timeUpdated: "2026-12-23T09:00:00.000Z" }))).toBe(0)
    })

    it("a position saved before its time was kept counts as the older one", () => {
        expect(newerStartSeconds(item({ position: 81_000 }), stream())).toBe(680)
        expect(newerStartSeconds(item({ position: 0 }), stream())).toBe(680)
    })

    it("another episode's position and a missing one change nothing, a finished stream starts over", () => {
        expect(newerStartSeconds(item({ position: 81_000 }), stream({ episodeNumber: 5 }))).toBe(81)
        expect(newerStartSeconds(item({ position: 81_000 }), undefined)).toBe(81)
        expect(newerStartSeconds(item({ position: 81_000 }), stream({ currentTime: 1400 }))).toBe(0)
    })

    it("the watch position written along with the download's", () => {
        expect(watchPositionToSave(item(), 700, false, 1420)).toEqual({ kind: "onlinestream", mediaId: 9, episodeNumber: 4, currentTime: 700, duration: 1420 })
        expect(watchPositionToSave(item(), 0, true, 1420)).toMatchObject({ currentTime: 1420, duration: 1420 })
        expect(watchPositionToSave(item(), 700, false, 0)).toBeNull()
        expect(watchPositionToSave(item({ mediaId: 0 }), 700, false, 1420)).toBeNull()
        expect(watchPositionToSave(item({ episode: "Special" }), 700, false, 1420)).toBeNull()
    })
})
