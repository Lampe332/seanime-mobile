import type { Day, Edges, Flags, Numbers, Sorted, Texts } from "./base"

export type AL_FuzzyDateInput = Day
export type AL_MediaFormat = "TV" | "TV_SHORT" | "MOVIE" | "SPECIAL" | "OVA" | "ONA" | "MUSIC" | "MANGA" | "NOVEL" | "ONE_SHOT"
export type AL_MediaListStatus = "CURRENT" | "PLANNING" | "COMPLETED" | "DROPPED" | "PAUSED" | "REPEATING"
export type AL_MediaSeason = "WINTER" | "SPRING" | "SUMMER" | "FALL"
export type AL_MediaStatus = "FINISHED" | "RELEASING" | "NOT_YET_RELEASED" | "CANCELLED" | "HIATUS"
export type AL_MediaSort =
    | "SEARCH_MATCH"
    | Sorted<
        | "ID" | "TYPE" | "FORMAT" | "STATUS" | "TITLE_ROMAJI" | "TITLE_ENGLISH" | "TITLE_NATIVE"
        | "START_DATE" | "END_DATE" | "UPDATED_AT" | "SCORE" | "POPULARITY" | "TRENDING" | "FAVOURITES"
        | "EPISODES" | "DURATION" | "CHAPTERS" | "VOLUMES"
    >

type Media = {
    id: number
    idMal?: number
    type?: "ANIME" | "MANGA"
    format?: AL_MediaFormat
    status?: AL_MediaStatus
    season?: AL_MediaSeason
    title?: Partial<Texts<"english" | "native" | "romaji" | "userPreferred">>
    synonyms?: string[]
    description?: string
    genres?: string[]
    meanScore?: number
    isAdult?: boolean
    countryOfOrigin?: string
    siteUrl?: string
    bannerImage?: string
    coverImage?: Partial<Texts<"color" | "extraLarge" | "large" | "medium">>
    startDate?: Day
    endDate?: Day
}

type Airing = Numbers<"airingAt" | "episode" | "timeUntilAiring">

export type AL_BaseAnime = Media & {
    seasonYear?: number
    episodes?: number
    duration?: number
    trailer?: Partial<Texts<"id" | "site" | "thumbnail">>
    nextAiringEpisode?: Airing
}

export type AL_BaseManga = Media & Partial<Numbers<"chapters" | "volumes">>

// Detail pages

type Character = Partial<Texts<"gender" | "age" | "description" | "siteUrl">> & {
    id: number
    isFavourite: boolean
    dateOfBirth?: Day
    name?: { full?: string; native?: string; alternative?: string[] }
    image?: { large?: string }
}

type Ranking = {
    type: "RATED" | "POPULAR"
    rank: number
    context: string
    format: AL_MediaFormat
    allTime?: boolean
    season?: AL_MediaSeason
    year?: number
}

type Relation =
    | "ADAPTATION" | "PREQUEL" | "SEQUEL" | "PARENT" | "SIDE_STORY" | "CHARACTER" | "SUMMARY"
    | "ALTERNATIVE" | "SPIN_OFF" | "OTHER" | "SOURCE" | "COMPILATION" | "CONTAINS"

type Around<M, Recommended> = {
    characters?: Edges<{ id?: number; name?: string; node?: Character; role?: "MAIN" | "SUPPORTING" | "BACKGROUND" }>
    rankings?: Ranking[]
    recommendations?: Edges<{ node?: { mediaRecommendation?: Recommended } }>
    relations?: Edges<{ node?: M; relationType?: Relation }>
}

type RecommendedAnime = Omit<
    AL_BaseAnime,
    "seasonYear" | "synonyms" | "countryOfOrigin" | "genres" | "duration" | "endDate" | "nextAiringEpisode"
>

export type AL_AnimeDetailsById_Media = Around<AL_BaseAnime, RecommendedAnime>
    & Pick<AL_BaseAnime, "id" | "siteUrl" | "description" | "genres" | "duration" | "meanScore" | "startDate" | "endDate" | "trailer">
    & {
        averageScore?: number
        popularity?: number
        staff?: Edges<{ role?: string; node?: { id: number; name?: { full?: string } } }>
        studios?: { nodes?: { id: number; name: string }[] }
    }

export type AL_MangaDetailsById_Media = Around<AL_BaseManga, Omit<AL_BaseManga, "genres">>
    & Pick<AL_BaseAnime, "id" | "siteUrl" | "genres" | "duration">

// Personal lists

type ListEntry<M> = {
    id: number
    media?: M
    status?: AL_MediaListStatus
    notes?: string
    private?: boolean
    startedAt?: Day
    completedAt?: Day
} & Partial<Numbers<"progress" | "score" | "repeat" | "createdAt" | "updatedAt">>

type MediaList<M> = { name?: string; status?: AL_MediaListStatus; isCustomList?: boolean; entries?: ListEntry<M>[] }
type Collection<M> = { MediaListCollection?: { lists?: MediaList<M>[] } }

export type AL_AnimeCollection = Collection<AL_BaseAnime>
export type AL_AnimeCollection_MediaListCollection_Lists = MediaList<AL_BaseAnime>
export type AL_AnimeCollection_MediaListCollection_Lists_Entries = ListEntry<AL_BaseAnime>
export type AL_MangaCollection = Collection<AL_BaseManga>
export type AL_MangaCollection_MediaListCollection_Lists = MediaList<AL_BaseManga>
export type AL_MangaCollection_MediaListCollection_Lists_Entries = ListEntry<AL_BaseManga>

// Search results

type Paged<T> = {
    Page?: T & {
        pageInfo?: Partial<Numbers<"currentPage" | "lastPage" | "perPage" | "total">> & { hasNextPage?: boolean }
    }
}

export type AL_ListAnime = Paged<{ media?: AL_BaseAnime[] }>
export type AL_ListManga = Paged<{ media?: AL_BaseManga[] }>
export type AL_ListRecentAnime_Page_AiringSchedules = Airing & { id: number; media?: AL_BaseAnime }
export type AL_ListRecentAnime = Paged<{ airingSchedules?: AL_ListRecentAnime_Page_AiringSchedules[] }>

type Studio = { id: number; name: string } & Flags<"isAnimationStudio">

export type AL_StudioDetails = { Studio?: Studio & { media?: { nodes?: AL_BaseAnime[] } } }

// Statistics

type StatRows<T> = (T & Numbers<"count" | "meanScore" | "minutesWatched" | "chaptersRead"> & { mediaIds?: number[] })[]

type CommonStats = Numbers<"count" | "meanScore"> & {
    genres?: StatRows<{ genre?: string }>
    statuses?: StatRows<{ status?: AL_MediaListStatus }>
    scores?: StatRows<{ score?: number }>
    startYears?: StatRows<{ startYear?: number }>
    releaseYears?: StatRows<{ releaseYear?: number }>
}

export type AL_AnimeStats = CommonStats & Numbers<"minutesWatched" | "episodesWatched"> & {
    formats?: StatRows<{ format?: AL_MediaFormat }>
    studios?: StatRows<{ studio?: Studio }>
}
export type AL_MangaStats = CommonStats & Numbers<"chaptersRead">
export type AL_Stats = { animeStats?: AL_AnimeStats; mangaStats?: AL_MangaStats }
