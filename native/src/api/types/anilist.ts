import type { Day, Edges, Flags, Numbers, Sorted, Texts } from "./base"

export type PartialDate = Day
export type AnilistFormat = "TV" | "TV_SHORT" | "MOVIE" | "SPECIAL" | "OVA" | "ONA" | "MUSIC" | "MANGA" | "NOVEL" | "ONE_SHOT"
export type ListStatus = "CURRENT" | "PLANNING" | "COMPLETED" | "DROPPED" | "PAUSED" | "REPEATING"
export type AnilistSeason = "WINTER" | "SPRING" | "SUMMER" | "FALL"
export type AnilistStatus = "FINISHED" | "RELEASING" | "NOT_YET_RELEASED" | "CANCELLED" | "HIATUS"
export type AnilistSort =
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
    format?: AnilistFormat
    status?: AnilistStatus
    season?: AnilistSeason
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

export type AnilistAnime = Media & {
    seasonYear?: number
    episodes?: number
    duration?: number
    trailer?: Partial<Texts<"id" | "site" | "thumbnail">>
    nextAiringEpisode?: Airing
}

export type AnilistManga = Media & Partial<Numbers<"chapters" | "volumes">>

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
    format: AnilistFormat
    allTime?: boolean
    season?: AnilistSeason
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
    AnilistAnime,
    "seasonYear" | "synonyms" | "countryOfOrigin" | "genres" | "duration" | "endDate" | "nextAiringEpisode"
>

export type AnilistAnimeDetails = Around<AnilistAnime, RecommendedAnime>
    & Pick<AnilistAnime, "id" | "siteUrl" | "description" | "genres" | "duration" | "meanScore" | "startDate" | "endDate" | "trailer">
    & {
        averageScore?: number
        popularity?: number
        staff?: Edges<{ role?: string; node?: { id: number; name?: { full?: string } } }>
        studios?: { nodes?: { id: number; name: string }[] }
    }

export type AnilistMangaDetails = Around<AnilistManga, Omit<AnilistManga, "genres">>
    & Pick<AnilistAnime, "id" | "siteUrl" | "genres" | "duration">

// Personal lists

type ListEntry<M> = {
    id: number
    media?: M
    status?: ListStatus
    notes?: string
    private?: boolean
    startedAt?: Day
    completedAt?: Day
} & Partial<Numbers<"progress" | "score" | "repeat" | "createdAt" | "updatedAt">>

type MediaList<M> = { name?: string; status?: ListStatus; isCustomList?: boolean; entries?: ListEntry<M>[] }
type Collection<M> = { MediaListCollection?: { lists?: MediaList<M>[] } }

export type AnilistAnimeLists = Collection<AnilistAnime>
export type AnilistAnimeList = MediaList<AnilistAnime>
export type AnilistAnimeListEntry = ListEntry<AnilistAnime>
export type AnilistMangaLists = Collection<AnilistManga>
export type AnilistMangaList = MediaList<AnilistManga>
export type AnilistMangaListEntry = ListEntry<AnilistManga>

// Search results

type Paged<T> = {
    Page?: T & {
        pageInfo?: Partial<Numbers<"currentPage" | "lastPage" | "perPage" | "total">> & { hasNextPage?: boolean }
    }
}

export type AnimeSearchPage = Paged<{ media?: AnilistAnime[] }>
export type MangaSearchPage = Paged<{ media?: AnilistManga[] }>
export type AiringSlot = Airing & { id: number; media?: AnilistAnime }
export type AiringPage = Paged<{ airingSchedules?: AiringSlot[] }>

type Studio = { id: number; name: string } & Flags<"isAnimationStudio">

export type AnilistStudio = { Studio?: Studio & { media?: { nodes?: AnilistAnime[] } } }

// Statistics

type StatRows<T> = (T & Numbers<"count" | "meanScore" | "minutesWatched" | "chaptersRead"> & { mediaIds?: number[] })[]

type CommonStats = Numbers<"count" | "meanScore"> & {
    genres?: StatRows<{ genre?: string }>
    statuses?: StatRows<{ status?: ListStatus }>
    scores?: StatRows<{ score?: number }>
    startYears?: StatRows<{ startYear?: number }>
    releaseYears?: StatRows<{ releaseYear?: number }>
}

export type AnilistAnimeStats = CommonStats & Numbers<"minutesWatched" | "episodesWatched"> & {
    formats?: StatRows<{ format?: AnilistFormat }>
    studios?: StatRows<{ studio?: Studio }>
}
export type AnilistMangaStats = CommonStats & Numbers<"chaptersRead">
export type AnilistStats = { animeStats?: AnilistAnimeStats; mangaStats?: AnilistMangaStats }
