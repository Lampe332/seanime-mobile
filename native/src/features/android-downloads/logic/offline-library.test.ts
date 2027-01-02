import type { AnilistAnime, OfflinePreview, SavedMediaOverview, OnlineEpisode } from "@/api/types"
import { describe, expect, it } from "vitest"
import { activePreset, audioLabel, batchRequest, canResume, clock, collapsedEpisodes, downloadPercent, downloadPresets, downloadWish, filterGroups, folderBytes, followingEpisode, formatSize, groupItems, isHeightMissing, isStarted, nextEpisode, noticeName, offlineColumns, offlineNotices, pendingMeta, pickerEpisodeTitle, plainText, previewText, resumeAction, savedQuality, savedText, savedSummary, sheetQuality, showsProgress, startedItems, stateLabel, storedEpisodes, totalBytes, type OfflineItem, watchedShare, wishedHeight } from "./offline-library"

const en = (en: string) => en
const de = (_en: string, de: string) => de

const item = (id: string, values: Partial<OfflineItem> = {}): OfflineItem => ({
    id, key: id, status: "ready", ready: true, mediaId: 1, provider: "p", episode: id, dubbed: false, quality: "1080p", server: "", audioLanguage: "ja",
    progress: 100, bytes: 300 * 1024 ** 2, position: 0, files: { video: "video.mp4" }, order: Number(id) || 0, title: "Frieren", metadataSaved: true, ...values,
})

const snapshot = (items: OfflineItem[], waiting = ""): SavedMediaOverview => ({ items, wifiOnly: true, network: { known: true, connected: true, metered: false }, waiting })

describe("offline library", () => {
    it("groups by anime, sorts anime by title and episodes by number", () => {
        const groups = groupItems([item("10"), item("2"), item("1", { mediaId: 2, title: "Apothecary" }), item("3", { mediaId: 0, title: undefined })])
        expect(groups.map(group => group.key)).toEqual(["title-", "media-2", "media-1"])
        expect(groups[2].items.map(entry => entry.id)).toEqual(["2", "10"])
    })

    it("offers the first started episode, else the first saved one", () => {
        expect(nextEpisode([item("1"), item("2", { position: 90000 }), item("3", { position: 1000 })])?.id).toBe("2")
        expect(nextEpisode([item("1", { ready: false, status: "downloading", position: 5000 }), item("2")])?.id).toBe("2")
        expect(nextEpisode([item("1", { ready: false, status: "queued" })])).toBeUndefined()
        expect(startedItems([item("1"), item("2", { position: 20000 }), item("3", { ready: false, status: "paused", position: 90000 })]).map(e => e.id)).toEqual(["2"])
    })

    it("counts an episode watched to the end as watched, not as started", () => {
        const watched = item("1", { position: 21 * 60000, watchedAt: 5 })
        expect(isStarted(watched)).toBe(false)
        expect(startedItems([watched, item("2", { position: 20000 })]).map(e => e.id)).toEqual(["2"])
        // the next one is offered, not the end of the one already seen
        expect(nextEpisode([watched, item("2")])?.id).toBe("2")
        // all seen: the first one again
        expect(nextEpisode([watched, item("2", { watchedAt: 6 })])?.id).toBe("1")
    })

    it("shows the next few episodes of a long list", () => {
        const items = Array.from({ length: 12 }, (_, i) => item(String(i + 1), i < 4 ? { watchedAt: 1 } : {}))
        expect(collapsedEpisodes(items, 5).map(e => e.id)).toEqual(["5", "6", "7", "8", "9"])
        expect(collapsedEpisodes(items.slice(0, 7), 5).map(e => e.id)).toEqual(["3", "4", "5", "6", "7"])
        expect(collapsedEpisodes(items.slice(0, 3), 5)).toHaveLength(3)
    })

    it("says when a waiting download tries again", () => {
        const waiting = item("1", { status: "queued", ready: false, retryAt: 1000 + 4.2 * 60000 })
        expect(stateLabel(waiting, de, 1000)).toBe("Neuer Versuch in 5 Min.")
        expect(stateLabel(waiting, en, 1000)).toBe("Next try in 5 min")
        expect(stateLabel({ ...waiting, retryAt: 16_000 }, en, 1000)).toBe("Next try soon")
        expect(stateLabel({ ...waiting, retryAt: 16_000 }, de, 1000)).toBe("Neuer Versuch gleich")
        expect(stateLabel(waiting, en, 1000 + 5 * 60000)).toBe("Queued")
    })

    it("keeps the line of a moving download short: the bar and the heading already say what it does", () => {
        const loading = item("1", { status: "downloading", ready: false, progress: 0.28, quality: "Auto" })
        expect(pendingMeta(loading, de, "de")).toBe("28\u00A0% · Sub")
        expect(pendingMeta({ ...loading, dubbed: true }, en, "en")).toBe("28% · Dub")
        expect(pendingMeta({ ...loading, progress: 0 }, de, "de")).toBe("0\u00A0% · Sub")
        // a stopped one says why it does not move
        expect(pendingMeta({ ...loading, status: "paused", quality: "1080p" }, de, "de")).toBe("Pausiert · 28\u00A0% · Sub")
        expect(pendingMeta({ ...loading, status: "queued", progress: 0, quality: "1080p" }, en, "en")).toBe("Queued · Sub")
    })

    it("says in which quality a moving download comes and how big it gets", () => {
        const loading = item("1", { status: "downloading", ready: false, progress: 0.12, bytes: 36.7 * 1024 ** 2, size: 306 * 1024 ** 2 })
        expect(pendingMeta(loading, en, "en")).toBe("12% · 1080p · 37 of 306\u00A0MB")
        expect(pendingMeta({ ...loading, dubbed: true }, de, "de")).toBe("12\u00A0% · 1080p · 37 von 306\u00A0MB · Dub")
        // both numbers in the unit of the whole
        expect(pendingMeta({ ...loading, progress: 0.25, bytes: 0.5 * 1024 ** 3, size: 2 * 1024 ** 3 }, de, "de")).toBe("25\u00A0% · 1080p · 0,5 von 2\u00A0GB")
        // the source did not say how big it is: no guess
        expect(pendingMeta({ ...loading, progress: 0.01, bytes: 2 * 1024 ** 2, size: undefined }, en, "en")).toBe("1% · 1080p · 2\u00A0MB")
        expect(pendingMeta({ ...loading, progress: 0.5, bytes: 0 }, en, "en")).toBe("50% · 1080p")
    })

    it("does not promise three times the size while the large picture of an episode loads before its small sound", () => {
        // One Piece 651 in 480p on 2 January 2027: 124 MB in all, 21 MB of them at 5 %; it said 424 MB
        const loading = item("1", { status: "downloading", ready: false, quality: "480p", size: 150 * 1024 ** 2 })
        expect(pendingMeta({ ...loading, progress: 0.05, bytes: 21 * 1024 ** 2 }, en, "en")).toBe("5% · 480p · 21 of 164\u00A0MB")
        expect(pendingMeta({ ...loading, progress: 0.8, bytes: 110 * 1024 ** 2 }, en, "en")).toBe("80% · 480p · 110 of 140\u00A0MB")
    })

    describe("the picked quality before the download", () => {
        const MB = 1024 ** 2
        const only = (more: Partial<OfflinePreview> = {}): OfflinePreview => ({ quality: "1080p", heights: [1080], bytes: 306 * MB, ...more })

        it("is named with the size of an episode, and of all picked ones", () => {
            expect(previewText(only(), "1080p", 1, en, "en")).toBe("1080p, about 306\u00A0MB per episode.")
            expect(previewText(only(), null, 1, de, "de")).toBe("1080p, etwa 306\u00A0MB pro Folge.")
            expect(previewText(only(), "1080p", 10, en, "en")).toBe("1080p, about 306\u00A0MB per episode. About 3\u00A0GB in total.")
            // 1072 lines are the source's 1080p
            expect(previewText(only({ quality: "1072p" }), "1080p", 1, en, "en")).toBe("1072p, about 306\u00A0MB per episode.")
        })

        it("says which one comes instead when the source lacks it", () => {
            expect(previewText(only({ quality: "480p", bytes: 190 * MB }), "360p", 1, en, "en")).toBe("360p isn't available here. 480p is loaded, about 190\u00A0MB per episode.")
            expect(previewText(only(), "360p", 2, de, "de")).toBe("360p gibt es hier nicht. Geladen wird 1080p, etwa 306\u00A0MB pro Folge. Zusammen etwa 612\u00A0MB.")
            expect(previewText(only({ bytes: null }), "360p", 3, en, "en")).toBe("360p isn't available here. 1080p is loaded.")
        })

        it("promises nothing the source does not say", () => {
            expect(previewText(only({ bytes: null }), "1080p", 3, en, "en")).toBe("1080p is loaded. The source doesn't say how big it is.")
            expect(previewText(only({ quality: "Auto", heights: [] }), "360p", 1, en, "en")).toBe("About 306\u00A0MB per episode. The source doesn't name the quality.")
            expect(previewText(only({ quality: "Auto", heights: [], bytes: null }), "360p", 1, en, "en")).toBeNull()
        })

        it("calls a height missing only when the source's heights are known", () => {
            expect(isHeightMissing(360, only())).toBe(true)
            expect(isHeightMissing(1080, only({ heights: [1072, 480] }))).toBe(false)
            expect(isHeightMissing(360, only({ heights: [] }))).toBe(false)
            expect(isHeightMissing(360, undefined)).toBe(false)
        })
    })

    it("counts only finished episodes as saved", () => {
        const loading = item("3", { status: "downloading", ready: false, progress: 0.5, bytes: 150 * 1024 ** 2, mediaId: 2, title: "Apothecary" })
        expect(savedSummary([item("1"), item("2"), loading])).toEqual({ anime: 1, episodes: 2, bytes: 600 * 1024 ** 2 })
        expect(savedSummary([loading])).toEqual({ anime: 0, episodes: 0, bytes: 0 })
    })

    it("pauses moving downloads, resumes paused ones and retries failed ones", () => {
        expect(canResume(item("1", { ready: false, status: "downloading" }))).toBe(false)
        expect(canResume(item("1", { ready: false, status: "paused" }))).toBe(true)
        expect(resumeAction(item("1", { ready: false, status: "paused" }))).toBe("resume")
        expect(resumeAction(item("1", { ready: false, status: "failed" }))).toBe("retry")
    })

    it("keeps showing partial progress while paused or failed, never for saved episodes", () => {
        expect(showsProgress(item("1", { ready: false, status: "paused", progress: 40 }))).toBe(true)
        expect(showsProgress(item("1", { ready: false, status: "queued", progress: 0 }))).toBe(false)
        expect(showsProgress(item("1"))).toBe(false)
    })

    it("labels every server state in both languages", () => {
        expect(stateLabel(item("1", { status: "resolving", ready: false }), de)).toBe("Quelle wird vorbereitet")
        expect(stateLabel(item("1", { status: "queued", ready: false }), en)).toBe("Queued")
        expect(stateLabel(item("1"), de)).toBe("Offline verfügbar")
    })

    it("shares watched only with a known runtime", () => {
        expect(watchedShare(item("1", { duration: 24, position: 12 * 60000 }))).toBe(0.5)
        expect(watchedShare(item("1", { duration: 24, position: 30 * 60000 }))).toBe(1)
        expect(watchedShare(item("1"))).toBeUndefined()
    })

    it("plays the next saved episode of the same anime", () => {
        const items = [item("1"), item("2", { ready: false, status: "queued" }), item("3"), item("4", { mediaId: 2 })]
        expect(followingEpisode(items, items[0])?.id).toBe("3")
        expect(followingEpisode(items, items[2])).toBeUndefined()
    })

    it("formats sizes and clock like the old page", () => {
        expect(formatSize(1.5 * 1024 ** 3, "en")).toBe("1.5 GB")
        expect(formatSize(300 * 1024 ** 2, "de")).toBe("300 MB")
        expect(clock(83000)).toBe("01:23")
        expect(plainText("A<br>B &amp; <i>C</i>")).toBe("A B & C")
    })

    it("counts the manga folders into the storage used by downloads", () => {
        const unreadable = { get size(): number | null { throw new Error("no access") } }
        const manga = folderBytes([{ size: 40 * 1024 ** 2 }, { size: null }, unreadable, { size: Number.NaN }, { size: 2 * 1024 ** 2 }])
        expect(manga).toBe(42 * 1024 ** 2)
        // the tablet showed "0 MB" with 42 MB of chapters and no episode
        expect(totalBytes([]) + manga).toBe(42 * 1024 ** 2)
        expect(totalBytes([item("1"), item("2")]) + manga).toBe(642 * 1024 ** 2)
        expect(folderBytes([])).toBe(0)
    })

    it("uses one column on phones and 320dp cells from 600dp", () => {
        expect(offlineColumns(412)).toBe(1)
        expect(offlineColumns(600)).toBe(2)
        expect(offlineColumns(1000)).toBe(3)
        expect(offlineColumns(2000)).toBe(4)
    })

    it("filters anime by ready and active episodes", () => {
        const groups = groupItems([item("1"), item("2", { mediaId: 2, title: "B", ready: false, status: "downloading" })])
        expect(filterGroups(groups, "ready").map(group => group.key)).toEqual(["media-1"])
        expect(filterGroups(groups, "active").map(group => group.key)).toEqual(["media-2"])
        expect(filterGroups(groups, "all")).toHaveLength(2)
    })
})

describe("episode picker", () => {
    it("treats saved and queued episodes in the same audio as stored, failed ones as free", () => {
        const items = [
            item("1"), item("2", { ready: false, status: "queued" }), item("3", { ready: false, status: "failed" }),
            item("4", { audioLanguage: "de", dubbed: true }), item("5", { audioLanguage: "", dubbed: false }), item("6", { mediaId: 2 }),
        ]
        expect([...storedEpisodes(items, 1, false)].sort()).toEqual([1, 2, 5])
        expect([...storedEpisodes(items, 1, true)]).toEqual([4])
        expect([audioLabel(item("8", { audioLanguage: "en", dubbed: true }), en => en), audioLabel(item("8", { dubbed: true }), en => en), audioLabel(item("8"), en => en)]).toEqual(["English", "Dub", "Sub"])
        expect([savedText([item("7", { audioLanguage: "en", dubbed: true })], 1, 7, true, en => en), savedText([item("7", { dubbed: true })], 1, 7, true, en => en), savedText([item("7")], 1, 7, false, en => en)]).toEqual(["Saved · English", "Saved", "Saved"])
        // a dub in any other language is a saved dub as well
        expect([...storedEpisodes([item("7", { audioLanguage: "en", dubbed: true })], 1, true)]).toEqual([7])
    })

    it("names an episode by its number while its title is a spoiler", () => {
        const episode: OnlineEpisode = { number: 3, title: "The Hero Dies" }
        expect(pickerEpisodeTitle(episode, false, de)).toBe("The Hero Dies")
        expect(pickerEpisodeTitle(episode, true, de)).toBe("Folge 3")
        expect(pickerEpisodeTitle({ number: 3, metadata: { episodeTitle: "Meta" } as OnlineEpisode["metadata"] }, false, en)).toBe("Meta")
        expect(pickerEpisodeTitle({ number: 3 }, false, en)).toBe("Episode 3")
    })

    it("offers season, from the current episode and this episode", () => {
        expect(downloadPresets([1, 2, 3, 5], 3)).toEqual({ season: [1, 2, 3, 5], from: [3, 5], this: [3] })
        expect(downloadPresets([1, 2], 4).this).toEqual([])
        expect(downloadPresets([1, 2], null).from).toEqual([1, 2])
    })

    it("turns on one quick selection, the first, when two hold the same episodes", () => {
        const presets = downloadPresets([1, 2, 3], 1)
        const chips = [{ id: "season", numbers: presets.season }, { id: "from", numbers: presets.from }, { id: "this", numbers: presets.this }]
        expect(activePreset(new Set([1, 2, 3]), chips)).toBe("season")
        expect(activePreset(new Set([1]), chips)).toBe("this")
        expect(activePreset(new Set([2, 3]), chips)).toBeNull()
        expect(activePreset(new Set(), [{ id: "this", numbers: [] }])).toBeNull()
    })

    it("builds the batch request with Auto quality and short descriptions", () => {
        const media = { id: 7, title: { romaji: "Sousou no Frieren" }, coverImage: { large: "cover" }, bannerImage: "banner" } as AnilistAnime
        const episodes: OnlineEpisode[] = [
            { number: 2, title: "Two", description: "x".repeat(500) },
            { number: 1, metadata: { episodeTitle: "One", episodeMetadata: { image: "img" } } as OnlineEpisode["metadata"] },
            { number: 3 },
        ]
        const request = batchRequest(media, episodes, new Set([1, 2]), { provider: "anime", server: null, quality: null, dubbed: false })
        expect(request).toMatchObject({ mediaId: 7, provider: "anime", server: "", quality: "Auto", dubbed: false, title: "Sousou no Frieren", coverUrl: "cover", bannerUrl: "banner" })
        expect(request.episodes.map(episode => episode.number)).toEqual([1, 2])
        expect(request.episodes[0]).toMatchObject({ title: "One", image: "img", description: "" })
        expect(request.episodes[1].description).toHaveLength(400)
    })

    it("names a quality as a fact only for the current episode alone, else as a wish", () => {
        expect(sheetQuality(new Set([3]), 3, "1080p", "480p", en)).toBe("1080p")
        expect(sheetQuality(new Set([3, 4]), 3, "1080p", "480p", en)).toBe("480p preferred")
        expect(sheetQuality(new Set([4]), 3, "1080p", "480p", de)).toBe("480p bevorzugt")
        // the pick of the sheet wins over the player's; the same height keeps the label of the stream that plays
        expect(downloadWish("720p", "VidMoly - 480p")).toBe("720p")
        expect(downloadWish("480p", "VidMoly - 480p")).toBe("VidMoly - 480p")
        expect(downloadWish(undefined, "480p")).toBe("480p")
        expect(downloadWish("1080p", null)).toBe("1080p")
        expect([wishedHeight("VidMoly - 480p"), wishedHeight(null), wishedHeight("Auto")]).toEqual([480, 1080, 1080])
        expect(sheetQuality(new Set([3]), 3, null, "480p", en)).toBe("480p preferred")
        expect(sheetQuality(new Set([3]), 3, null, "auto", en)).toBe("Auto")
        expect(sheetQuality(new Set(), null, null, null, en)).toBe("Auto")
    })

    it("names the height of a saved episode only when it is known", () => {
        expect(savedQuality(item("1", { quality: "720p" }))).toBe("720p")
        expect(savedQuality(item("1", { quality: "Auto" }))).toBeNull()
        expect(savedQuality(item("1", { ready: false, status: "queued", quality: "720p" }))).toBeNull()
    })
})

describe("download notices", () => {
    it("announces nothing for the first snapshot after the start", () => {
        expect(offlineNotices(undefined, snapshot([item("1")], "wifi"))).toEqual([])
    })

    it("announces finished and failed episodes once", () => {
        const before = snapshot([item("1", { ready: false, status: "downloading" }), item("2", { ready: false, status: "downloading" })])
        const after = snapshot([item("1"), item("2", { ready: false, status: "failed", failure: "CONNECTION" })])
        expect(offlineNotices(before, after).map(n => n.kind)).toEqual(["finished", "failed"])
        expect(offlineNotices(after, after)).toEqual([])
    })

    it("counts an episode queued and finished between two snapshots", () => {
        expect(offlineNotices(snapshot([]), snapshot([item("1")])).map(n => n.kind)).toEqual(["finished"])
    })

    it("starts and ends the Wi-Fi notice", () => {
        expect(offlineNotices(snapshot([]), snapshot([], "wifi"))).toEqual([{ kind: "waiting-wifi" }])
        expect(offlineNotices(snapshot([], "wifi"), snapshot([], ""))).toEqual([{ kind: "waiting-wifi-over" }])
        expect(offlineNotices(snapshot([], "internet"), snapshot([], "internet"))).toEqual([])
    })

    it("names the episode in both languages", () => {
        expect(noticeName(item("3"), de)).toBe("Frieren · Folge 3")
        expect(noticeName(item("3", { title: "" }), en)).toBe("Anime episode · Episode 3")
    })
})

describe("downloadPercent", () => {
    it("shows the core's 0 to 1 as percent", () => {
        expect([0, 0.004, 0.3, 0.996, 1].map(progress => downloadPercent({ progress }))).toEqual([0, 0, 30, 100, 100])
    })
})
