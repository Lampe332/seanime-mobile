import type { AnilistAnime, SavedMediaOverview, OnlineEpisode } from "@/api/types"
import { describe, expect, it } from "vitest"
import { audioLabel, batchRequest, canResume, choiceNote, clock, collapsedEpisodes, downloadLabel, downloadPercent, downloadPresets, downloadStart, episodeCounts, episodeRange, filterGroups, folderBytes, followingEpisode, formatSize, groupItems, inRows, isStarted, loadableEpisodes, markedChoice, nextEpisode, noticeName, offlineColumns, type OfflineItem, offlineNotices, pendingMeta, pickedBeside, pickerEpisodeTitle, plainText, qualityChoices, resumeAction, savedQuality, savedSummary, savedText, selectionName, showsProgress, spaceNote, splitWaiting, startedItems, stateLabel, storedEpisodes, totalBytes, typicalEpisode, watchedShare } from "./offline-library"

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
        expect(pendingMeta(loading, en, "en")).toBe("37 of 306\u00A0MB · 1080p")
        expect(pendingMeta({ ...loading, dubbed: true }, de, "de")).toBe("37 von 306\u00A0MB · 1080p · Dub")
        // both numbers in the unit of the whole
        expect(pendingMeta({ ...loading, progress: 0.25, bytes: 0.5 * 1024 ** 3, size: 2 * 1024 ** 3 }, de, "de")).toBe("0,5 von 2\u00A0GB · 1080p")
        // the source did not say how big it is: no guess
        expect(pendingMeta({ ...loading, progress: 0.01, bytes: 2 * 1024 ** 2, size: undefined }, en, "en")).toBe("2\u00A0MB · 1080p")
        expect(pendingMeta({ ...loading, progress: 0.5, bytes: 0 }, en, "en")).toBe("50% · 1080p")
    })

    it("does not promise three times the size while the large picture of an episode loads before its small sound", () => {
        // One Piece 651 in 480p on 2 January 2027: 124 MB in all, 21 MB of them at 5 %; it said 424 MB
        const loading = item("1", { status: "downloading", ready: false, quality: "480p", size: 150 * 1024 ** 2 })
        expect(pendingMeta({ ...loading, progress: 0.05, bytes: 21 * 1024 ** 2 }, en, "en")).toBe("21 of 150\u00A0MB · 480p")
        expect(pendingMeta({ ...loading, progress: 0.8, bytes: 110 * 1024 ** 2 }, en, "en")).toBe("110 of 150\u00A0MB · 480p")
    })

    describe("the qualities before the download", () => {
        const MB = 1024 ** 2
        const choice = (height: number, size: number | null, subtitled = true) => ({ height, bytes: size && size * MB, subtitled })
        // One Piece 651 and 1, English, as Medley had them on 2 January 2027
        const usual = [choice(1080, 453), choice(480, 125)]
        const odd = [choice(1080, 342), choice(720, 458)]

        it("are those the source has, the usual ones without a size while nobody knows", () => {
            expect(qualityChoices({ choices: usual })).toBe(usual)
            expect(qualityChoices(undefined).map(({ height, bytes }) => [height, bytes])).toEqual([[1080, null], [720, null], [480, null], [360, null]])
        })

        it("start with the wanted one, else the best below it, else the smallest file", () => {
            expect(markedChoice(usual, "480p")).toBe(usual[1])
            expect(markedChoice(usual, "VidMoly - 1072p")).toBe(usual[0])
            expect(markedChoice(usual, "720p")).toBe(usual[1])
            expect(markedChoice(usual, null)).toBe(usual[0])
            expect(markedChoice(usual, "360p")).toBe(usual[1])
            // 720p is the larger file here
            expect(markedChoice(odd, "480p")).toBe(odd[0])
            expect(markedChoice([choice(1080, null), choice(720, null)], "480p").height).toBe(720)
            expect(markedChoice([choice(0, 300)], "480p").height).toBe(0)
        })

        it("say what sets them apart, only when all sizes are known", () => {
            expect(usual.map(one => choiceNote(one, usual, true, en))).toEqual(["Best picture", "Smallest file"])
            expect(odd.map(one => choiceNote(one, odd, true, de))).toEqual(["Bestes Bild und kleinste Datei", ""])
            const open = [choice(1080, null), choice(480, 125)]
            expect(open.map(one => choiceNote(one, open, true, en))).toEqual(["", ""])
            expect(choiceNote(usual[0], [usual[0]], true, en)).toBe("")
            // a dub without the subtitles the other has
            const bare = [choice(1080, 767), choice(360, 99, false)]
            expect(bare.map(one => choiceNote(one, bare, true, de))).toEqual(["Bestes Bild", "Kleinste Datei · Ohne Untertitel"])
            expect(choiceNote(bare[1], bare, false, de)).toBe("Kleinste Datei")
            expect(choiceNote(choice(480, 1, false), [choice(1080, 2, false), choice(480, 1, false)], true, en)).not.toContain("subtitles")
        })

        it("put the whole size on the button", () => {
            expect(downloadLabel(1, 125 * MB, en, "en")).toBe("Download · about\u00A0125\u00A0MB")
            expect(downloadLabel(6, 150 * MB, de, "de")).toBe("6 Folgen laden · etwa\u00A0900\u00A0MB")
            expect(downloadLabel(10, 306 * MB, en, "en")).toBe("Download 10 episodes · about\u00A03\u00A0GB")
            expect(downloadLabel(1, null, de, "de")).toBe("Herunterladen")
            expect(downloadLabel(3, null, en, "en")).toBe("Download 3 episodes")
            expect(downloadLabel(0, null, en, "en")).toBe("Pick an episode")
            // the longest series there is: short, and the size moves to the next line as a whole
            expect(downloadLabel(1180, 330.3 * MB, en, "en")).toBe("Download 1180 episodes · about\u00A0381\u00A0GB")
            expect(downloadLabel(1180, 330.3 * MB, de, "de")).toBe("1180 Folgen laden · etwa\u00A0381\u00A0GB")
            expect(downloadLabel(1180, null, de, "de")).toBe("1180 Folgen laden")
        })

        it("say before the tap that the choice does not fit on the phone", () => {
            expect(spaceNote(1180, 330.3 * MB, 50 * 1024 * MB, en, "en")).toBe("Not enough space: 50\u00A0GB free")
            expect(spaceNote(1180, 330.3 * MB, 50 * 1024 * MB, de, "de")).toBe("Nicht genug Platz: 50\u00A0GB frei")
            expect(spaceNote(3, 330 * MB, 50 * 1024 * MB, en, "en")).toBe("")
            // the loader stops with 256 MB left
            expect(spaceNote(1, 800 * MB, 1000 * MB, en, "en")).toBe("Not enough space: 1,000\u00A0MB free")
            expect(spaceNote(1, 700 * MB, 1000 * MB, en, "en")).toBe("")
            // a full phone is known, not unknown
            expect(spaceNote(1, 700 * MB, 0, en, "en")).toBe("Not enough space: 0\u00A0MB free")
            // nothing is claimed without both numbers
            expect(spaceNote(1180, null, 50 * 1024 * MB, en, "en")).toBe("")
            expect(spaceNote(1180, 330 * MB, null, en, "en")).toBe("")
            expect(spaceNote(0, 330 * MB, 0, en, "en")).toBe("")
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

    it("shows the next three of a long queue and everything that moves or stopped", () => {
        const waiting = (id: number) => item(String(id), { status: "queued", ready: false })
        const items = [item("1", { status: "downloading", ready: false }), ...Array.from({ length: 1177 }, (_, i) => waiting(i + 2)),
            item("1179", { status: "paused", ready: false }), item("1180", { status: "resolving", ready: false })]
        const { shown, hidden } = splitWaiting(items)
        expect(shown.map(entry => entry.id)).toEqual(["1", "2", "3", "4", "1179", "1180"])
        expect(hidden).toHaveLength(1174)
        expect(hidden[0].id).toBe("5")
        expect(splitWaiting([1, 2, 3].map(waiting))).toEqual({ shown: [1, 2, 3].map(waiting), hidden: [] })
    })

    it("counts saved, waiting and failed episodes of one anime apart", () => {
        expect(episodeCounts([item("1"), item("2", { status: "queued", ready: false }), item("3", { status: "paused", ready: false }), item("4", { status: "failed", ready: false })]))
            .toEqual({ saved: 1, pending: 2, failed: 1 })
        expect(episodeCounts([item("1", { status: "queued", ready: false })])).toEqual({ saved: 0, pending: 1, failed: 0 })
    })

    it("formats sizes and clock like the old page", () => {
        expect(formatSize(99.4 * 1024 ** 3, "en")).toBe("99.4\u00A0GB")
        expect(formatSize(380.6 * 1024 ** 3, "de")).toBe("381\u00A0GB")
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

    it("starts with the page's episode, else the next one to watch, else the first that is left", () => {
        expect(downloadStart([1, 2, 3], 2, 0)).toBe(2)
        expect(downloadStart([1, 3, 4], 2, 2)).toBe(3)
        expect(downloadStart([1, 2], null, 5)).toBe(1)
        expect(downloadStart([], 1, 0)).toBeNull()
    })

    it("offers one episode, the next five and all, and nothing twice", () => {
        expect(downloadPresets([1, 2, 3, 5, 6, 7, 8], 3)).toEqual({ one: [3], next: [3, 5, 6, 7, 8], all: [1, 2, 3, 5, 6, 7, 8] })
        expect(downloadPresets([1, 2, 3], 1)).toEqual({ one: [1], next: [], all: [1, 2, 3] })
        expect(downloadPresets([1, 2, 3], 3).next).toEqual([])
        expect(downloadPresets([4], 4)).toEqual({ one: [4], next: [], all: [] })
        expect(downloadPresets([], null)).toEqual({ one: [], next: [], all: [] })
    })

    it("takes typed numbers as a range, in either order, without the saved ones", () => {
        const available = [649, 650, 652, 653, 654]
        expect(episodeRange(available, "650", "653")).toEqual([650, 652, 653])
        expect(episodeRange(available, "653", "650")).toEqual([650, 652, 653])
        expect(episodeRange(available, "652", "")).toEqual([652])
        expect(episodeRange(available, "9999", "")).toEqual([])
        expect(episodeRange(available, "", "")).toEqual([])
    })

    it("starts an empty From at the episode its field shows", () => {
        const available = [650, 651, 652, 653, 654]
        expect(episodeRange(available, "", "653", 651)).toEqual([651, 652, 653])
        expect(episodeRange(available, "", "651", 651)).toEqual([651])
        // nobody asked for the way back: "10" is still being typed, or From is missing
        expect(episodeRange([...Array(700).keys()], "", "10", 651)).toEqual([])
        expect(episodeRange(available, "", "", 651)).toEqual([])
    })

    it("says how an episode on its way stands, not that it is saved", () => {
        const text = (values: Partial<OfflineItem>, dubbed = false) => savedText([item("7", { ready: false, dubbed, ...values })], 1, 7, dubbed, de)
        expect([text({ status: "queued" }), text({ status: "downloading" }), text({ status: "paused" }), text({ status: "ready", ready: true })])
            .toEqual(["In der Warteschlange", "Wird heruntergeladen", "Pausiert", "Gespeichert"])
        expect(text({ status: "paused", audioLanguage: "en" }, true)).toBe("Pausiert · Englisch")
        // a failed try beside the one that loads does not speak for it
        expect(savedText([item("7", { status: "failed", ready: false }), item("7", { status: "queued", ready: false })], 1, 7, false, en)).toBe("Queued")
    })

    it("keeps what was picked over a change of language", () => {
        const wanted = new Set([4, 5, 6])
        expect([...pickedBeside(wanted, new Set([4, 5]), 7)]).toEqual([6])
        // all of them are saved in that language: the next one to load, and the picked ones again on the way back
        expect([...pickedBeside(wanted, new Set([4, 5, 6]), 7)]).toEqual([7])
        expect([...pickedBeside(wanted, new Set(), 4)]).toEqual([4, 5, 6])
        expect([...pickedBeside(wanted, new Set([4, 5, 6]), null)]).toEqual([])
        // nothing picked stays nothing
        expect([...pickedBeside(new Set(), new Set(), 1)]).toEqual([])
    })

    it("offers only the episodes the queue takes", () => {
        const episodes = [0, 1, 12, 12.5, 13, -1, Number.NaN].map(number => ({ number }))
        expect(loadableEpisodes(episodes).map(episode => episode.number)).toEqual([0, 1, 12, 13])
    })

    it("groups a very long list in one pass", () => {
        const many = Array.from({ length: 60000 }, (_, index) => item(String(60000 - index)))
        const before = performance.now()
        const [group] = groupItems(many)
        expect(performance.now() - before).toBeLessThan(1000)
        expect([group.items.length, group.items[0].episode, group.items[59999].episode]).toEqual([60000, "1", "60000"])
    })

    it("cuts a list into the rows of a grid", () => {
        expect(inRows([1, 2, 3, 4, 5], 3)).toEqual([[1, 2, 3], [4, 5]])
        expect(inRows([1, 2], 1)).toEqual([[1], [2]])
        expect(inRows([], 3)).toEqual([])
        expect(inRows([1, 2], 0)).toEqual([[1], [2]])
    })

    it("names what is picked, and lets the middle one stand for all", () => {
        expect(selectionName(new Set([651]), de)).toBe("Folge 651")
        expect(selectionName(new Set([653, 651, 652]), en)).toBe("Episodes 651 to 653")
        expect(selectionName(new Set([1, 5]), de)).toBe("2 Folgen")
        expect(selectionName(new Set(), en)).toBe("No episode picked")
        expect([typicalEpisode(new Set([5, 1, 3])), typicalEpisode(new Set([1, 2])), typicalEpisode(new Set())]).toEqual([3, 1, null])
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
        expect([0, 0.004, 0.3, 0.996, 1].map(progress => downloadPercent({ progress, bytes: 0 }))).toEqual([0, 0, 30, 100, 100])
        // "262 of 652 MB": the share of the bytes, as the text beside it
        expect(downloadPercent({ progress: 0.27, bytes: 262, size: 534 })).toBe(40)
        expect(downloadPercent({ progress: 1, bytes: 262, size: 534 })).toBe(100)
    })

    it("keeps one total while the picture and the sound come in different shares", () => {
        // 138 MB in all; the projection went from 135 to 153
        const MB = 1024 ** 2
        for (const [progress, bytes] of [[0.1, 11], [0.3, 46], [0.5, 84], [0.9, 125]]) {
            const loading = item("1", { status: "downloading", ready: false, quality: "480p", size: 138 * MB, progress, bytes: bytes * MB })
            expect(pendingMeta(loading, en, "en")).toBe(`${bytes} of 138\u00A0MB · 480p`)
            expect(downloadPercent({ progress, bytes: bytes * MB, size: 138 * MB })).toBe(Math.round(bytes / 138 * 100))
        }
        // never less than what came
        expect(pendingMeta(item("1", { status: "downloading", ready: false, quality: "480p", size: 138 * MB, progress: 0.99, bytes: 145 * MB }), en, "en")).toBe("145 of 145\u00A0MB · 480p")
        // the source was far off: what came counts
        expect(pendingMeta(item("1", { status: "downloading", ready: false, quality: "480p", size: 138 * MB, progress: 0.5, bytes: 120 * MB }), en, "en")).toBe("120 of 189\u00A0MB · 480p")
    })

    it("never runs backwards, and starts over with a download that starts over", () => {
        const at = (progress: number, bytes: number, id = "bar") => downloadPercent({ id, progress, bytes, size: 100 })
        expect(at(0.3, 44)).toBe(44)
        // 46 of 117: the bar waits for it
        expect(at(0.29, 46)).toBe(44)
        expect(at(0.5, 60)).toBe(60)
        // a part that broke off is loaded again
        expect(at(0.48, 58)).toBe(60)
        expect(at(0.3, 44, "other")).toBe(44)
        expect(at(0, 0)).toBe(0)
        expect(at(0.1, 11)).toBe(11)
        expect(at(1, 100)).toBe(100)
        expect(at(0.1, 11)).toBe(11)
    })
})
