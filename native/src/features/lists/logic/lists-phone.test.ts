import { MEDIA_STATUS_LABELS } from "@/features/media/logic/media-labels"
import { AnilistAnimeStats, AnilistMangaStats } from "@/api/types"
import { COLLECTION_SORTING_OPTIONS, DEFAULT_COLLECTION_PARAMS, filterListEntries } from "@/lib/helpers/filtering"
import { describe, expect, it } from "vitest"
import {
    adultFilter,
    airedEpisodes,
    countActiveFilters,
    countValues,
    emptyListText,
    EMPTY_LISTS_FILTERS,
    filterPhoneLists,
    formatIn,
    formatInSpoken,
    formatScore,
    groupCounts,
    groupMetaText,
    genreFacet,
    getCardInfo,
    getListFacts,
    getListYears,
    getPhoneLists,
    formatMeanScore,
    getStatsView,
    getStatusTabs,
    getTagChips,
    LISTS_SORTING_OPTIONS,
    listDataOf,
    newEpisodes,
    orderedFacet,
    pickStatus,
    RELEASE_STATUSES,
    scoreScale,
    searchPhoneLists,
    statsCountedTitles,
    statusLabel,
    validSorting,
} from "./lists-phone"

const NOW = Date.UTC(2026, 9, 21, 12)
const DAY = 86_400_000
const en = (english: string) => english
const de = (_: string, german: string) => german

function anime(id: number, title: string, extra: Record<string, unknown> = {}) {
    return { id, title: { userPreferred: title, english: `${title} EN`, romaji: title }, synonyms: [], genres: [], status: "FINISHED", ...extra } as any
}
function entry(media: any, status: string, progress = 0, extra: Record<string, unknown> = {}) {
    return { id: media.id * 10, media, status, progress, score: 0, ...extra } as any
}

const raw = [
    { status: "COMPLETED", isCustomList: false, entries: [entry(anime(1, "Berserk", { genres: ["Action", "Drama"] }), "COMPLETED", 25, { score: 85 })] },
    { status: "CURRENT", isCustomList: false, entries: [
            entry(anime(2, "Overgeared", { status: "RELEASING", episodes: 12, format: "TV",
                nextAiringEpisode: { episode: 7, airingAt: (NOW + 2 * DAY) / 1000, timeUntilAiring: 0 } }), "CURRENT", 4),
            entry(anime(3, "Mushoku Tensei", { episodes: 14, genres: ["Drama"], format: "MOVIE" }), "CURRENT", 14),
            entry(anime(4, "Adult One", { isAdult: true }), "CURRENT", 1),
            { id: 99, media: null, status: "CURRENT" },
        ] },
    { status: "PLANNING", isCustomList: false, entries: [entry(anime(5, "Blue Lock", { status: "NOT_YET_RELEASED", season: "FALL", seasonYear: 2026 }), "PLANNING")] },
    { status: "DROPPED", isCustomList: false, entries: [] },
    { name: "Favourites", isCustomList: true, entries: [entry(anime(1, "Berserk", { genres: ["Action", "Drama"] }), "COMPLETED", 25, { score: 85 })] },
] as any[]

describe("phone lists", () => {
    it("orders status lists, then custom lists; drops entries without media and, unless allowed, adult ones", () => {
        const lists = getPhoneLists(raw, false)
        expect(lists.map(list => [list.key, list.entries.length])).toEqual([["CURRENT", 2], ["PLANNING", 1], ["COMPLETED", 1], ["DROPPED", 0], ["custom:Favourites", 1]])
        expect(getPhoneLists(raw, true)[0].entries.map(e => e.media!.id)).toEqual([2, 3, 4])
        expect(getPhoneLists(undefined, true)).toEqual([])
    })

    it("tabs only for lists with entries, counted after the filters, and keeps the choice while it has a tab", () => {
        const lists = getPhoneLists(raw, false)
        const filtered = filterPhoneLists("anime", lists, { ...EMPTY_LISTS_FILTERS, genres: ["Drama"] }, "SCORE_DESC", false, null)
        const tabs = getStatusTabs("anime", lists, filtered)
        expect(tabs.map(tab => [tab.value, tab.label[0], tab.count])).toEqual([["CURRENT", "Watching", 1], ["PLANNING", "Planning", 0], ["COMPLETED", "Completed", 1],
            ["custom:Favourites", "Favourites", 1]])
        expect(getStatusTabs("manga", lists, filtered)[0].label).toEqual(["Reading", "Lese ich"])
        expect(pickStatus("PLANNING", tabs)).toBe("PLANNING")
        expect(pickStatus("DROPPED", tabs)).toBe("CURRENT")
        expect(pickStatus("CURRENT", tabs.map(tab => ({ ...tab, count: tab.value === "COMPLETED" ? 1 : 0 })).slice(1))).toBe("COMPLETED")
        expect(pickStatus(null, [])).toBeNull()
    })

    it("filters like the desktop (AND genres, format, adult only while allowed) and searches every title", () => {
        const lists = getPhoneLists(raw, true)
        const current = (filters = EMPTY_LISTS_FILTERS, adult = true) =>
            filterPhoneLists("anime", lists, filters, "TITLE", adult, null)[0].entries.map(e => e.media!.id)
        expect(current({ ...EMPTY_LISTS_FILTERS, genres: ["Drama", "Action"] })).toEqual([])
        expect(current({ ...EMPTY_LISTS_FILTERS, format: "MOVIE" })).toEqual([3])
        expect(current({ ...EMPTY_LISTS_FILTERS, format: "TV" })).toEqual([2])
        // Manga have no anime formats: a format left from the anime list must not empty them.
        expect(filterPhoneLists("manga", lists, { ...EMPTY_LISTS_FILTERS, format: "MOVIE" }, "TITLE", true, null)[0].entries.map(e => e.media!.id))
            .toEqual([4, 3, 2])
        expect(current({ ...EMPTY_LISTS_FILTERS, adult: true })).toEqual([4])
        // With adult content off the switch cannot hide everything.
        expect(filterPhoneLists("anime", getPhoneLists(raw, false), { ...EMPTY_LISTS_FILTERS, adult: true }, "TITLE", false, null)[0].entries).toHaveLength(2)
        expect(current({ ...EMPTY_LISTS_FILTERS, status: "RELEASING" })).toEqual([2])
        const searched = searchPhoneLists(filterPhoneLists("anime", lists, EMPTY_LISTS_FILTERS, "TITLE", true, null), "  mushoku   tensei ")
        expect(searched[0].entries.map(e => e.media!.id)).toEqual([3])
        expect(searchPhoneLists(lists, "overgeared en")[0].entries.map(e => e.media!.id)).toEqual([2])
    })

    it("sorts Title (Z-A) from Z to A (shared fix) and keeps undated entries last when sorting by dates", () => {
        const entries = ["Alpha", "Charlie", "Bravo"].map((title, i) => entry(anime(i + 1, title), "COMPLETED"))
        const titles = (sorting: string) => filterListEntries("anime", entries, { ...DEFAULT_COLLECTION_PARAMS, sorting: sorting as any }, true)
            .map(e => e.media?.title?.userPreferred)
        expect(titles("TITLE")).toEqual(["Alpha", "Bravo", "Charlie"])
        expect(titles("TITLE_DESC")).toEqual(["Charlie", "Bravo", "Alpha"])

        const dated = [entry(anime(1, "Undated"), "COMPLETED"), entry(anime(2, "Old"), "COMPLETED", 0, { completedAt: { year: 2020, month: 1, day: 1 } }),
            entry(anime(3, "New"), "COMPLETED", 0, { completedAt: { year: 2025, month: 1, day: 1 } })]
        const list = [{ key: "COMPLETED", status: "COMPLETED", name: "COMPLETED", custom: false, entries: dated }]
        expect(filterPhoneLists("anime", list, EMPTY_LISTS_FILTERS, "END_DATE_DESC", true, null)[0].entries.map(e => e.media!.title!.userPreferred))
            .toEqual(["New", "Old", "Undated"])
    })

    it("offers the 16 desktop sorts with German labels and falls back to the highest score", () => {
        expect(LISTS_SORTING_OPTIONS.map(option => option.value)).toEqual(COLLECTION_SORTING_OPTIONS.map(option => option.value))
        expect(LISTS_SORTING_OPTIONS).toHaveLength(16)
        for (const option of LISTS_SORTING_OPTIONS) expect(option.de).not.toBe(option.en)
        expect(validSorting("TITLE_DESC")).toBe("TITLE_DESC")
        expect(validSorting("AIRDATE")).toBe("SCORE_DESC")
    })
})

describe("phone list cards", () => {
    const lists = getPhoneLists(raw, false)
    const [overgeared, mushoku] = lists[0].entries

    it("counts aired episodes from the next airing, or all of a finished show", () => {
        expect(airedEpisodes(overgeared.media as any, NOW)).toBe(6)
        expect(airedEpisodes(overgeared.media as any, NOW + 3 * DAY)).toBe(7)
        expect(airedEpisodes(anime(9, "x", { status: "FINISHED", episodes: 24 }), NOW)).toBe(24)
        expect(airedEpisodes(anime(9, "x", { status: "RELEASING" }), NOW)).toBeNull()
    })

    it("a series group counts its parts being watched or read like single cards do", () => {
        const parts = [overgeared, mushoku, entry(anime(8, "Done", { status: "FINISHED", episodes: 24 }), "PLANNING")]
        expect(groupCounts("anime", parts, NOW, () => 9, null)).toEqual({ fresh: 2, unread: 0, unwatched: 0 })
        expect(groupCounts("anime", parts, NOW, () => 9, () => undefined)).toEqual({ fresh: 2, unread: 0, unwatched: 2 })
        expect(groupCounts("anime", parts, NOW, () => 9, id => id === 3 ? 5 : undefined)).toEqual({ fresh: 2, unread: 0, unwatched: 7 })
        const manga = [entry(anime(20, "A"), "CURRENT"), entry(anime(21, "B"), "COMPLETED"), entry(anime(22, "C"), "REPEATING")]
        expect(groupCounts("manga", manga, NOW, () => 9, () => 4)).toEqual({ fresh: 0, unread: 9, unwatched: 0 })
    })

    it("adult off takes the adult tags along", () => {
        expect(adultFilter(false, ["Ahegao", "Time Travel"])).toEqual({ adult: false, tags: ["Time Travel"] })
        expect(adultFilter(true, ["Ahegao", "Time Travel"])).toEqual({ adult: true, tags: ["Ahegao", "Time Travel"] })
    })

    it("watching anime: bar, progress tag, new episodes of a running show and the next airing", () => {
        expect(getCardInfo("anime", overgeared, NOW)).toMatchObject({ progress: { value: 4, total: 12 }, tag: "4/6", fresh: 2, unwatched: 2,
            meta: { kind: "airing", episode: 7 }, canContinue: true })
        expect(getCardInfo("anime", mushoku, NOW)).toMatchObject({ tag: "14/14", fresh: 0, unwatched: 0, meta: { kind: "season" } })
        // A rewatch has episodes left, not new ones.
        const unknownTotal = entry(anime(8, "Long", { status: "RELEASING", nextAiringEpisode: { episode: 1101, airingAt: (NOW + DAY) / 1000 } }), "REPEATING", 1000)
        expect(getCardInfo("anime", unknownTotal, NOW)).toMatchObject({ progress: { value: 1000, total: 1100 }, tag: "1000/1100", fresh: 0, unwatched: 100 })
    })

    it("new episodes only for running shows: a finished or never started show has episodes left", () => {
        const finished = entry(anime(9, "Done", { status: "FINISHED", episodes: 12 }), "CURRENT", 6)
        expect(getCardInfo("anime", finished, NOW)).toMatchObject({ fresh: 0, unwatched: 6, tag: "6/12" })
        expect(newEpisodes(finished.media, 6, NOW)).toBe(0)
        expect(newEpisodes(overgeared.media as any, 4, NOW)).toBe(2)
        expect(getCardInfo("anime", entry(anime(10, "Unstarted", { status: "FINISHED", episodes: 6 }), "CURRENT", 0), NOW)).toMatchObject({ fresh: 0, unwatched: 6 })
    })

    it("every scored title shows its score; running and upcoming titles say so in every list; manga show chapters once", () => {
        expect(getCardInfo("anime", lists[2].entries[0], NOW)).toMatchObject({ score: 8.5, meta: { kind: "season" }, canContinue: false })
        expect(getCardInfo("anime", lists[2].entries[0], NOW).tag).toBeUndefined()
        expect(getCardInfo("anime", lists[1].entries[0], NOW).meta).toEqual({ kind: "upcoming" })
        const paused = getCardInfo("anime", entry(anime(6, "Paused"), "PAUSED", 3, { score: 70 }), NOW)
        expect(paused).toMatchObject({ tag: "3", canContinue: true, score: 7 })
        expect(paused.progress).toBeUndefined()
        expect(getCardInfo("anime", entry(overgeared.media, "PLANNING"), NOW).meta).toMatchObject({ kind: "airing", episode: 7 })
        expect(getCardInfo("anime", entry(anime(11, "Airing", { status: "RELEASING" }), "DROPPED", 2), NOW)).toMatchObject({ meta: { kind: "releasing" }, tag: "2" })
        const manga = { id: 7, title: { userPreferred: "Overgeared" }, chapters: 344, status: "RELEASING" } as any
        const reading = getCardInfo("manga", entry(manga, "CURRENT", 12), NOW)
        expect(reading).toMatchObject({ progress: { value: 12, total: 344 }, meta: { kind: "chapters", progress: 12, total: 344 }, canContinue: false })
        expect(reading.tag).toBeUndefined()
        expect(getCardInfo("manga", entry(manga, "CURRENT", 0), NOW).meta).toEqual({ kind: "count", total: 344 })
        expect(getCardInfo("manga", entry(manga, "PAUSED", 30), NOW)).toMatchObject({ tag: "30/344", meta: { kind: "releasing" } })
    })

    it("header facts count each title once and the watched running shows with new episodes (manga: unread chapters)", () => {
        expect(getListFacts("anime", lists, NOW)).toEqual({ total: 4, current: 2, fresh: 1, planned: 1, customSource: 0 })
        expect(getListFacts("manga", lists, NOW).fresh).toBe(0)
        expect(getListFacts("manga", lists, NOW, item => item.media!.id === 3 ? 5 : 0).fresh).toBe(1)
    })

    // "336 on the list, 312 in the stats": AniList's statistics.count leaves Planning out (checked against public
    // AniList profiles: count = sum of the status rows minus PLANNING), and custom-source entries are not on AniList.
    it("list total minus planned and custom-source titles is AniList's stats count", () => {
        const started = Array.from({ length: 300 }, (_, i) => entry(anime(100 + i, `S${i}`), i % 10 === 0 ? "DROPPED" : "COMPLETED"))
        const watching = Array.from({ length: 12 }, (_, i) => entry(anime(500 + i, `W${i}`), "CURRENT", 1))
        const planning = Array.from({ length: 24 }, (_, i) => entry(anime(700 + i, `P${i}`), "PLANNING"))
        const customSource = entry(anime(2 ** 31 + 5, "From an extension"), "CURRENT", 2)
        const collection = getPhoneLists([
            { status: "COMPLETED", isCustomList: false, entries: started.filter(e => e.status === "COMPLETED") },
            { status: "DROPPED", isCustomList: false, entries: started.filter(e => e.status === "DROPPED") },
            { status: "CURRENT", isCustomList: false, entries: [...watching, customSource] },
            { status: "PLANNING", isCustomList: false, entries: planning },
            // a custom list repeats titles of the status lists; they count once
            { name: "Favourites", isCustomList: true, entries: [started[0], planning[0]] },
        ] as any[], true)
        const facts = getListFacts("anime", collection, NOW)
        expect(facts).toMatchObject({ total: 337, planned: 24, customSource: 1 })

        const stats = { count: 312, statuses: [{ status: "COMPLETED", count: 270 }, { status: "DROPPED", count: 30 }, { status: "CURRENT", count: 12 },
            { status: "PLANNING", count: 24 }] } as unknown as AnilistAnimeStats
        const view = getStatsView("anime", stats, 2026)
        expect(statsCountedTitles(facts)).toBe(view.count)
        expect(view.count + view.planned).toBe(facts.total - facts.customSource)

        // The server's stats query sends no statuses (S22: `statuses: []`): the planned titles come from the list
        const bare = getStatsView("anime", { count: 312, statuses: [] } as unknown as AnilistAnimeStats, 2026, facts.planned)
        expect(bare.count + bare.planned).toBe(facts.total - facts.customSource)
        expect(getStatsView("anime", { count: 312, statuses: [] } as unknown as AnilistAnimeStats, 2026).planned).toBe(0)
    })

    // S22: "Planned 48" on the tab, "50" in the stats: AniList counts the 18+ titles the lists hide
    it("counts the stats' statuses like the list's tabs, without the hidden 18+ titles", () => {
        const stats = { count: 6, statuses: [{ status: "CURRENT", count: 3 }, { status: "COMPLETED", count: 3 }, { status: "PLANNING", count: 9 }] } as unknown as AnilistAnimeStats
        for (const showAdult of [false, true]) {
            const lists = getPhoneLists(raw as any[], showAdult)
            const own = lists.filter(list => !list.custom && list.entries.length)
            const view = getStatsView("anime", stats, 2026, undefined, undefined, lists)
            expect(Object.fromEntries(view.statuses.map(row => [row.key, row.count]))).toEqual(Object.fromEntries(own.map(list => [list.status, list.entries.length])))
            expect(view.statuses.find(row => row.key === "CURRENT")?.count).toBe(showAdult ? 3 : 2)
            expect(view.count + view.planned).toBe(own.reduce((sum, list) => sum + list.entries.length, 0))
        }
    })

    it("formats times, scores and list data like the desktop card", () => {
        expect([formatIn(en, 45 * 60_000), formatIn(en, 5 * 3_600_000), formatIn(de, 2 * DAY), formatIn(de, DAY), formatIn(en, 30_000)])
            .toEqual(["45 min", "5 h", "2 Tagen", "1 Tag", "1 min"])
        expect([formatInSpoken(en, 2 * DAY), formatInSpoken(de, 3_600_000), formatInSpoken(en, 60_000), formatInSpoken(de, 45 * 60_000)])
            .toEqual(["2 days", "1 Stunde", "1 minute", "45 Minuten"])
        expect([formatScore(en, 8.5), formatScore(de, 8.5), formatScore(en, 8)]).toEqual(["8.5", "8,5", "8"])
        expect(listDataOf(entry(anime(1, "a"), "COMPLETED", 3, { score: 70, repeat: 2, startedAt: { year: 2024, month: 2 } })))
            .toMatchObject({ progress: 3, score: 70, repeat: 2, status: "COMPLETED", startedAt: new Date(2024, 1, 1).toISOString(), completedAt: undefined })
    })

    it("counts days by the calendar, as the anime page does (H2-3)", () => {
        const now = new Date(2026, 11, 23, 1).getTime()
        const inMs = new Date(2027, 0, 3, 16).getTime() - now
        expect([formatIn(de, inMs, now), formatInSpoken(de, inMs, now)]).toEqual(["11 Tagen", "11 Tagen"])
    })

    it("names the release status apart from the list statuses in German", () => {
        const listNames = ["CURRENT", "REPEATING", "PLANNING", "PAUSED", "COMPLETED", "DROPPED"].map(status => statusLabel(status, "anime")[1])
        for (const status of RELEASE_STATUSES) expect(listNames).not.toContain(MEDIA_STATUS_LABELS[status][1])
    })
})

describe("phone list filter sheet", () => {
    const lists = getPhoneLists(raw, true)

    it("counts values of the shown list, keeps chosen ones and orders fixed chips, values with hits first", () => {
        const genres = countValues(lists, "CURRENT", media => media.genres ?? [])
        expect(genreFacet(genres, ["Comedy"])).toEqual([{ value: "Drama", count: 1 }, { value: "Action", count: 0 }, { value: "Comedy", count: 0 }])
        const releases = countValues(lists, "CURRENT", media => [media.status])
        expect(orderedFacet(releases, RELEASE_STATUSES, "HIATUS").map(chip => chip.value)).toEqual(["FINISHED", "RELEASING", "NOT_YET_RELEASED", "HIATUS"])
        expect(getListYears("anime", lists)).toEqual(["2026"])
    })

    it("tags: chosen first, then by count, adult ones only when allowed, 24 until expanded", () => {
        const counts = new Map<string, number>([["Isekai", 3], ["Bondage", 9], ["Magic", 5], ...Array.from({ length: 30 }, (_, i) => [`Tag ${i}`, 1] as [string, number])])
        const plain = getTagChips(counts, ["Tag 7"], { adult: false, query: "", expanded: false })
        expect(plain.chips.slice(0, 3).map(chip => chip.value)).toEqual(["Tag 7", "Magic", "Isekai"])
        expect(plain.chips).toHaveLength(24)
        expect(plain.total).toBe(32)
        expect(plain.available).toBe(32)
        expect(getTagChips(counts, [], { adult: true, query: "", expanded: true }).chips[0].value).toBe("Bondage")
        expect(getTagChips(counts, [], { adult: false, query: "mag", expanded: false }).chips.map(chip => chip.value)).toEqual(["Magic"])
    })

    it("counts active filters per genre and tag", () => {
        expect(countActiveFilters("anime", { ...EMPTY_LISTS_FILTERS, genres: ["A", "B"], format: "TV", adult: true }, false)).toBe(3)
        expect(countActiveFilters("manga", { ...EMPTY_LISTS_FILTERS, format: "TV", season: "FALL", year: "2020" }, true)).toBe(1)
    })
})

describe("phone list stats", () => {
    const animeStats = {
        count: 10, minutesWatched: 60 * 24 * 41, episodesWatched: 400, meanScore: 78.5,
        scores: [{ score: 80, count: 4 }, { score: 100, count: 1 }, { score: 0, count: 3 }],
        statuses: [{ status: "PLANNING", count: 2 }, { status: "COMPLETED", count: 6 }, { status: "CURRENT", count: 2 }],
        genres: [{ genre: "Drama", count: 3, minutesWatched: 600, meanScore: 80 }, { genre: "Action", count: 7, minutesWatched: 1200, meanScore: 75 }],
        formats: [{ format: "MOVIE", count: 1, minutesWatched: 120 }, { format: "TV", count: 9, minutesWatched: 5000 }],
        startYears: [{ startYear: 2025, count: 4 }, { startYear: 2026, count: 6 }],
        releaseYears: Array.from({ length: 14 }, (_, i) => ({ releaseYear: 2000 + i, count: i + 1 })),
        studios: [{ studio: { id: 1, name: "MAPPA" }, count: 2, meanScore: 81 }],
    } as unknown as AnilistAnimeStats

    it("uses the desktop math for facts and highlights", () => {
        const view = getStatsView("anime", animeStats, 2026)
        expect(view).toMatchObject({ count: 10, episodes: 400, finishedThisYear: null, finishedLastYear: null, modeScore: { score: 8, count: 4 },
            completion: { rate: 75, completed: 6, started: 8 }, topGenre: { genre: "Action", count: 7 }, peakYear: { year: 2026, count: 6 } })
    })

    it("ranks bars: scores high to low, statuses in desktop order, top 12 release years newest first", () => {
        const view = getStatsView("anime", animeStats, 2026)
        expect(view.scores.map(row => [row.key, row.score, row.ratio])).toEqual([["100", 10, 0.25], ["80", 8, 1]])
        expect(view.statuses.map(row => row.key)).toEqual(["CURRENT", "COMPLETED", "PLANNING"])
        expect(view.formats.map(row => row.key)).toEqual(["TV", "MOVIE"])
        expect(view.releaseYears.map(row => row.key)).toEqual(Array.from({ length: 12 }, (_, i) => String(2013 - i)))
        expect(view.studios[0]).toMatchObject({ key: "1", label: "MAPPA", count: 2 })
        const manga = getStatsView("manga", { count: 3, chaptersRead: 120, meanScore: 0 } as AnilistMangaStats, 2026)
        expect(manga).toMatchObject({ chapters: 120, formats: [], studios: [], completion: null, finishedThisYear: null })
    })

    it("reads the score scale once per list: a 100-point 10 (1/10) stays apart from 100 (10/10)", () => {
        const scores = [{ score: 100, count: 5 }, { score: 10, count: 2 }, { score: 80, count: 3 }]
        const view = getStatsView("anime", { ...animeStats, scores } as unknown as AnilistAnimeStats, 2026)
        expect(view.scores.map(row => [row.key, row.score])).toEqual([["100", 10], ["80", 8], ["10", 1]])
        expect(new Set(view.scores.map(row => row.key)).size).toBe(3)
        expect(view.modeScore).toEqual({ score: 10, count: 5 })
        expect([scoreScale(scores), scoreScale([{ score: 7 }, { score: 10 }])]).toEqual([10, 1])
    })
})

describe("emptyListText", () => {
    const english = (en: string) => en
    const german = (_en: string, de: string) => de
    it("names the list service the lists come from", () => {
        expect(emptyListText(english, "anime", "mal")).toBe("Anime you add on MyAnimeList show up here, sorted by status.")
        expect(emptyListText(german, "manga", "mal")).toBe("Manga, die du auf MyAnimeList hinzufügst, erscheinen hier nach Status sortiert.")
        expect(emptyListText(english, "anime", "anilist")).toContain("on AniList")
        expect(emptyListText(english, "manga", "device")).toContain("stay on this device")
    })
})

describe("stats numbers match the rest of the app (R20 V7, 16)", () => {
    it("takes the finished counts of the list, not AniList's start years", () => {
        const stats = { count: 318, startYears: [{ startYear: 2025, count: 4 }], statuses: [] } as unknown as AnilistAnimeStats
        const view = getStatsView("anime", stats, 2026, 24, { thisYear: 170, lastYear: 12 })
        expect(view).toMatchObject({ finishedThisYear: 170, finishedLastYear: 12, planned: 24 })
        // the start years still feed their own bars
        expect(view.startYears.map(row => row.key)).toEqual(["2025"])
    })

    it("writes every mean score as ★ x.x on the 0-10 scale", () => {
        expect(formatMeanScore(en, 98)).toBe("★ 9.8")
        expect(formatMeanScore(en, 100)).toBe("★ 10.0")
        expect(formatMeanScore(en, 75.4)).toBe("★ 7.5")
        expect(formatMeanScore((_en: string, de: string) => de, 98)).toBe("★ 9,8")
    })
})

describe("the line under a series group's cover", () => {
    const en = (english: string) => english
    const de = (_: string, german: string) => german

    it("starts with the group's average as ★ x.x", () => {
        expect(groupMetaText(en, 3, 8.7, 117)).toBe("★ 8.7 · 3 parts")
        expect(groupMetaText(de, 3, 8, 117)).toBe("★ 8,0 · 3 Teile")
        expect(groupMetaText(en, 3, null, 73)).toBe("3 parts")
    })

    it("keeps only the average where both do not fit", () => {
        expect(groupMetaText(en, 3, 8.7, 88)).toBe("★ 8.7")
        expect(groupMetaText(en, 3, 8.7, 117, 1.5)).toBe("★ 8.7")
    })
})
