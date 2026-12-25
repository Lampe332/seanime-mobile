import {
    AL_AnimeCollection_MediaListCollection_Lists_Entries,
    AL_BaseAnime,
    AL_BaseManga,
    AL_MangaCollection_MediaListCollection_Lists_Entries,
    AL_MediaFormat,
    AL_MediaSeason,
    AL_MediaStatus,
    Anime_Episode,
    Anime_LibraryCollectionEntry,
    Continuity_WatchHistory,
    Manga_CollectionEntry,
    Manga_MangaLatestChapterNumberItem,
} from "@/api/generated/types"
import { anilist_getUnwatchedCount } from "@/lib/helpers/media"
import { MangaEntryFilters } from "@/main/manga/_lib/manga-preferences"
import { getMangaEntryUnreadState } from "@/main/manga/_lib/manga-unread"
import { Nullish } from "@/types/common"

// ---- Choices in the settings and filter sheets ----

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ label, value }))

export const COLLECTION_SORTING_OPTIONS = options({
    SCORE_DESC: "Highest score",
    SCORE: "Lowest score",
    TITLE: "Title",
    TITLE_DESC: "Title (Z-A)",
    AUDIENCE_SCORE_DESC: "Highest audience score",
    AUDIENCE_SCORE: "Lowest audience score",
    PROGRESS_DESC: "Highest progress",
    PROGRESS: "Lowest progress",
    START_DATE_DESC: "Started recently",
    START_DATE: "Oldest start date",
    END_DATE_DESC: "Completed recently",
    END_DATE: "Oldest completion date",
    RELEASE_DATE_DESC: "Released recently",
    RELEASE_DATE: "Oldest release",
    CREATED_AT_DESC: "Date added (newest first)",
    UPDATED_AT_DESC: "Last updated",
})

export const ANIME_COLLECTION_SORTING_OPTIONS = [
    ...options({
        AIRDATE_DESC: "Aired recently and not up-to-date",
        AIRDATE: "Aired oldest and not up-to-date",
        UNWATCHED_EPISODES_DESC: "Most unwatched episodes",
        UNWATCHED_EPISODES: "Least unwatched episodes",
        LAST_WATCHED_DESC: "Most recent watch",
        LAST_WATCHED: "Least recent watch",
    }),
    ...COLLECTION_SORTING_OPTIONS,
]

export const MANGA_COLLECTION_SORTING_OPTIONS = [
    ...options({
        UNREAD_CHAPTERS_DESC: "Most unread chapters",
        UNREAD_CHAPTERS: "Least unread chapters",
    }),
    ...COLLECTION_SORTING_OPTIONS,
]

export const CONTINUE_WATCHING_SORTING_OPTIONS = options({
    AIRDATE_DESC: "Aired recently",
    AIRDATE: "Aired oldest",
    EPISODE_NUMBER_DESC: "Highest episode number",
    EPISODE_NUMBER: "Lowest episode number",
    UNWATCHED_EPISODES_DESC: "Most unwatched episodes",
    UNWATCHED_EPISODES: "Least unwatched episodes",
    SCORE_DESC: "Highest score",
    SCORE: "Lowest score",
    START_DATE_DESC: "Started recently",
    START_DATE: "Oldest start date",
    LAST_WATCHED_DESC: "Most recent watch",
    LAST_WATCHED: "Least recent watch",
    CREATED_AT_DESC: "Date added (newest first)",
    UPDATED_AT_DESC: "Last updated",
})

// ---- Parameters ----

export type CollectionType = "anime" | "manga"

type BothWays<T extends string> = T | `${T}_DESC`

type CollectionSorting = "CREATED_AT_DESC" | "UPDATED_AT_DESC"
    | BothWays<"START_DATE" | "END_DATE" | "SCORE" | "AUDIENCE_SCORE" | "RELEASE_DATE" | "PROGRESS" | "TITLE">

type ContinueWatchingSorting = "CREATED_AT_DESC" | "UPDATED_AT_DESC"
    | BothWays<"AIRDATE" | "EPISODE_NUMBER" | "UNWATCHED_EPISODES" | "SCORE" | "START_DATE" | "LAST_WATCHED">

type MediaFilters = {
    genre: string[] | null
    tags: string[] | null
    status: AL_MediaStatus | null
    format: AL_MediaFormat | null
    season: AL_MediaSeason | null
    year: string | null
    isAdult: boolean
}

export type CollectionParams<T extends CollectionType> = MediaFilters & (T extends "manga"
    ? { sorting: CollectionSorting, unreadOnly: boolean }
    : { sorting: CollectionSorting | BothWays<"AIRDATE">, continueWatchingOnly: boolean })

export const DEFAULT_COLLECTION_PARAMS: CollectionParams<"anime"> = {
    sorting: "SCORE_DESC",
    genre: null,
    tags: null,
    status: null,
    format: null,
    season: null,
    year: null,
    isAdult: false,
    continueWatchingOnly: false,
}

export const DEFAULT_ANIME_COLLECTION_PARAMS = DEFAULT_COLLECTION_PARAMS

// ---- Sorting ----

/** null goes to the end in both directions, undefined leaves the item out */
type SortValue = number | string | null | undefined
type SortKey<T> = (item: T, descending: boolean) => SortValue
/** Sorting name without "_DESC" → the value it compares */
type SortTable<T> = Record<string, SortKey<T>>

/** Comes after every real text and date */
const AFTER_ALL = "\uffff"

/** Descending is the ascending order turned around, so ties turn around as well. */
function sortedBy<T>(items: T[], key: SortKey<T>, descending = false): T[] {
    const missing = descending ? -1 : 1
    const sorted = items
        .map(item => ({ item, value: key(item, descending) }))
        .filter((row): row is { item: T, value: number | string | null } => row.value !== undefined)
        .sort((a, b) => {
            if (a.value === b.value) return 0
            if (a.value === null) return missing
            if (b.value === null) return -missing
            return a.value < b.value ? -1 : 1
        })
        .map(row => row.item)
    return descending ? sorted.reverse() : sorted
}

/** An unknown sorting keeps the order the items came in. */
function sortedByName<T>(items: T[], sorting: string, table: SortTable<T>): T[] {
    const descending = sorting.endsWith("_DESC")
    const key = table[descending ? sorting.slice(0, -"_DESC".length) : sorting]
    return key ? sortedBy(items, key, descending) : items
}

type Media = AL_BaseAnime | AL_BaseManga
type MediaEntry = { media?: Media }
type ListEntry = AL_AnimeCollection_MediaListCollection_Lists_Entries | AL_MangaCollection_MediaListCollection_Lists_Entries
type CollectionEntry = Anime_LibraryCollectionEntry | Manga_CollectionEntry

type FuzzyDay = { year?: number, month?: number, day?: number }
type Listing = {
    createdAt?: number
    updatedAt?: number
    score?: number
    progress?: number
    startedAt?: string | FuzzyDay
    completedAt?: string | FuzzyDay
}

/** AniList's lists carry the day in parts, the library as ISO text */
function dayValue(day: Nullish<string | FuzzyDay>): SortValue {
    if (!day || typeof day === "string") return day || null
    return day.year ? day.year * 10000 + (day.month || 1) * 100 + (day.day || 1) : null
}

function wholeDayValue(day: Nullish<string | FuzzyDay>): SortValue {
    if (day && typeof day !== "string" && !(day.month && day.day)) return undefined
    return dayValue(day) ?? undefined
}

const listingSorts = <T extends MediaEntry>(listing: (entry: T) => Listing | undefined): SortTable<T> => ({
    CREATED_AT: entry => listing(entry)?.createdAt || null,
    UPDATED_AT: entry => listing(entry)?.updatedAt || null,
    SCORE: entry => listing(entry)?.score || null,
    PROGRESS: entry => listing(entry)?.progress ?? 0,
    START_DATE: entry => dayValue(listing(entry)?.startedAt),
    END_DATE: entry => wholeDayValue(listing(entry)?.completedAt),
    AUDIENCE_SCORE: entry => entry.media?.meanScore || null,
    RELEASE_DATE: ({ media }) => media?.startDate?.year && media.startDate.month
        ? media.startDate.year * 100 + media.startDate.month
        : undefined,
})

const LIST_SORTS = listingSorts<ListEntry>(entry => entry)
const COLLECTION_SORTS = listingSorts<CollectionEntry>(entry => entry.listData)

const titleOf = (entry: MediaEntry) => entry.media?.title?.userPreferred

function sortedEntries<T extends MediaEntry>(entries: T[], sorting: string, table: SortTable<T>): T[] {
    if (sorting === "TITLE" || sorting === "TITLE_DESC") {
        const direction = sorting === "TITLE" ? 1 : -1
        return [...entries].sort((a, b) => direction * (titleOf(a) ?? "").localeCompare(titleOf(b) ?? ""))
    }
    return sortedByName(sortedBy(entries, entry => titleOf(entry) ?? AFTER_ALL, true), sorting, table)
}

// ---- Filters ----

const hasAll = (wanted: Nullish<string[]>, present: Nullish<string[]>) => !wanted?.length || wanted.every(name => present?.includes(name))

function matchesFilters(media: Media | undefined, params: MediaFilters, showAdult: boolean | undefined, tagMap: Nullish<Record<number, string[]>>) {
    if (media?.isAdult ? !showAdult : params.isAdult) return false
    if (params.format && media?.format !== params.format) return false
    if (params.season && media?.season !== params.season) return false
    if (params.status && media?.status !== params.status) return false
    if (params.year) {
        const year = Number(params.year)
        if ((media as AL_BaseAnime | undefined)?.seasonYear !== year && media?.startDate?.year !== year) return false
    }
    return hasAll(params.genre, media?.genres) && (!tagMap || hasAll(params.tags, media && tagMap[media.id]))
}

export function filterEntriesByTitle<T extends { media?: AL_BaseAnime | AL_BaseManga }[] | null | undefined>(arr: T, input: string): T {
    if (!arr) return [] as unknown as T
    const wanted = input.toLowerCase().trim().replace(/\s+/g, " ")
    if (!wanted || !arr.length) return arr
    return arr.filter(({ media }) => [media?.title?.english, media?.title?.userPreferred, media?.title?.romaji, ...(media?.synonyms ?? [])]
        .some(title => title?.toLowerCase().includes(wanted))) as T
}

/** An AniList list */
export function filterListEntries<T extends AL_MangaCollection_MediaListCollection_Lists_Entries[] | AL_AnimeCollection_MediaListCollection_Lists_Entries[], V extends CollectionType>(
    _type: V,
    entries: T | null | undefined,
    params: CollectionParams<V>,
    showAdultContent: boolean | undefined,
    mediaTagMap?: Record<number, string[]> | null,
): T {
    const shown = ((entries ?? []) as ListEntry[]).filter(entry => matchesFilters(entry.media, params, showAdultContent, mediaTagMap))
    return sortedEntries(shown, params.sorting, LIST_SORTS) as T
}

/** The part anime and manga libraries share */
function filterLibrary<E extends CollectionEntry>(entries: Nullish<E[]>, params: MediaFilters & { sorting: string }, showAdult: boolean | undefined,
    tagMap?: Record<number, string[]> | null): E[] {
    const shown = (entries ?? []).filter(entry => matchesFilters(entry.media, params, showAdult, tagMap))
    return sortedEntries<E>(shown, params.sorting, COLLECTION_SORTS)
}

/** The first item per id, as find() would give it */
function firstById<T>(items: Nullish<T[]>, idOf: (item: T) => number | undefined): Map<number | undefined, T> {
    const map = new Map<number | undefined, T>()
    for (const item of items ?? []) {
        const id = idOf(item)
        if (id !== undefined && !map.has(id)) map.set(id, item)
    }
    return map
}

/** Without files the count comes from AniList; a title seen to the end then goes last both ways. */
const unwatchedOnAnilist = (media: Nullish<AL_BaseAnime>, progress: Nullish<number>, descending: boolean) =>
    anilist_getUnwatchedCount(media, progress) || (descending ? 0 : 99999)

export function filterAnimeCollectionEntries<T extends Anime_LibraryCollectionEntry[]>(
    entries: T | null | undefined,
    params: CollectionParams<"anime">,
    showAdultContent: boolean | undefined,
    continueWatchingList: Anime_Episode[] | null | undefined,
    watchHistory: Continuity_WatchHistory | null | undefined,
    mediaTagMap?: Record<number, string[]> | null,
): T {
    const episodes = firstById(continueWatchingList, episode => episode.baseAnime?.id)
    const shown = filterLibrary<Anime_LibraryCollectionEntry>(entries, params, showAdultContent, mediaTagMap)
        .filter(entry => !params.continueWatchingOnly || !continueWatchingList || episodes.has(entry.media?.id))
    return sortedByName(shown, params.sorting, {
        AIRDATE: entry => episodes.get(entry.media?.id)?.episodeMetadata?.airDate || null,
        UNWATCHED_EPISODES: ({ media, libraryData, nakamaLibraryData, listData }, descending) =>
            [libraryData, nakamaLibraryData].find(data => data?.mainFileCount)?.unwatchedCount
            ?? unwatchedOnAnilist(media, listData?.progress, descending),
        LAST_WATCHED: entry => (entry.media && watchHistory?.[entry.media.id]?.timeUpdated) || null,
    }) as T
}

export function filterMangaCollectionEntries<T extends Manga_CollectionEntry[]>(
    entries: T | null | undefined,
    params: CollectionParams<"manga">,
    showAdultContent: boolean | undefined,
    storedProviders: Record<string, string> | null | undefined,
    storedProviderFilters: Record<number, MangaEntryFilters> | null | undefined,
    latestChapterNumbers: Record<number, Manga_MangaLatestChapterNumberItem[]> | null | undefined,
): T {
    const shown = filterLibrary<Manga_CollectionEntry>(entries, params, showAdultContent)
    if (!storedProviders || !storedProviderFilters || !latestChapterNumbers) return (params.unreadOnly ? [] : shown) as unknown as T

    const unreadOf = ({ media, listData }: Manga_CollectionEntry) => {
        const state = getMangaEntryUnreadState(media?.id ?? 0, listData?.progress ?? 0, latestChapterNumbers, storedProviders, storedProviderFilters)
        return state.known ? state.unread : null
    }
    return sortedByName(params.unreadOnly ? shown.filter(unreadOf) : shown, params.sorting, { UNREAD_CHAPTERS: unreadOf }) as T
}

export function sortContinueWatchingEntries(
    entries: Anime_Episode[] | null | undefined,
    sorting: ContinueWatchingSorting,
    libraryEntries: Anime_LibraryCollectionEntry[] | null | undefined,
    watchHistory: Continuity_WatchHistory | null | undefined,
): Anime_Episode[] {
    const library = firstById(libraryEntries, entry => entry?.media?.id)
    const listed = (episode: Anime_Episode) => library.get(episode.baseAnime?.id)?.listData
    return sortedByName(sortedBy(entries ?? [], episode => episode.displayTitle ?? AFTER_ALL), sorting, {
        CREATED_AT: episode => listed(episode)?.createdAt || null,
        UPDATED_AT: episode => listed(episode)?.updatedAt || null,
        EPISODE_NUMBER: episode => episode.episodeNumber,
        // an episode without a date counts as the newest
        AIRDATE: episode => episode.episodeMetadata?.airDate ?? AFTER_ALL,
        UNWATCHED_EPISODES: (episode, descending) => library.get(episode.baseAnime?.id)?.libraryData?.unwatchedCount
            ?? unwatchedOnAnilist(episode.baseAnime, listed(episode)?.progress, descending),
        SCORE: episode => listed(episode)?.score || null,
        START_DATE: episode => listed(episode)?.startedAt || null,
        LAST_WATCHED: episode => (episode.baseAnime && watchHistory?.[episode.baseAnime.id]?.timeUpdated) || null,
    })
}
