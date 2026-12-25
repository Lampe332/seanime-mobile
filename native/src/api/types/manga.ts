import type { AL_BaseManga, AL_MediaListStatus } from "./anilist"
import type { Numbers, Row, Texts } from "./base"
import type { Anime_EntryListData } from "./library"

// Entries and collections

export type Manga_EntryListData = Anime_EntryListData
export type Manga_Entry = { mediaId: number; media?: AL_BaseManga; listData?: Manga_EntryListData }
export type Manga_CollectionEntry = Manga_Entry
export type Manga_CollectionList = {
    type?: AL_MediaListStatus
    status?: AL_MediaListStatus
    entries?: Manga_CollectionEntry[]
}
export type Manga_Collection = { lists?: Manga_CollectionList[] }

// Chapters and pages

export type HibikeManga_SearchResult = Texts<"provider" | "id" | "title"> & {
    synonyms?: string[]
    year?: number
    image?: string
    imageHeaders?: Record<string, string>
    searchRating?: number
}

export type HibikeManga_ChapterDetails = Texts<"provider" | "id" | "url" | "title" | "chapter">
    & Partial<Texts<"scanlator" | "language" | "updatedAt">>
    & { index: number; rating?: number }

export type Manga_ChapterContainer = { mediaId: number; provider: string; chapters?: HibikeManga_ChapterDetails[] }

export type Manga_PageContainer = Texts<"provider" | "chapterId"> & {
    mediaId: number
    isDownloaded: boolean
    pages?: (Texts<"provider" | "url"> & { index: number; headers?: Record<string, string> })[]
    pageDimensions?: Record<number, Numbers<"width" | "height">>
}

export type Manga_MangaLatestChapterNumberItem = Texts<"provider" | "scanlator" | "language"> & { number: number }

// Source per manga

export type Manga_MangaEntryPreference = {
    provider: string
    filters?: Record<string, { scanlators?: string[]; language: string }>
}
export type Manga_MangaPreferences = { entries?: Record<number, Manga_MangaEntryPreference> }
export type Manga_MappingResponse = { mangaId?: string }
export type Manga_MappingPreview = { chapterCount: number; latest: string; languages?: string[]; scanlators?: string[] }

type SourceChange = { mediaId: number } & Texts<"title" | "kind">

export type Manga_MangaSourceRefreshJob = Numbers<"current" | "total"> & {
    id: string
    mode: "refresh_selected" | "find_missing" | "refresh_and_find" | "reevaluate_all"
    status: "running" | "stopping" | "completed" | "cancelled" | "failed"
    stage: "refreshing" | "discovering" | "done"
    result: Numbers<"refreshed" | "found" | "replaced" | "notFound" | "failed"> & {
        changes?: SourceChange[]
        issues?: (SourceChange & { providers?: string[] })[]
    }
    error?: string
}

// Downloads

export type ChapterDownloader_DownloadID = { mediaId: number } & Texts<"provider" | "chapterId" | "chapterNumber">
export type Models_ChapterDownloadQueueItem = Row<ChapterDownloader_DownloadID & { status: string; pageData?: string[] }>
export type Manga_ProviderDownloadMap = Record<string, Texts<"chapterId" | "chapterNumber">[]>
export type Manga_MediaDownloadData = Record<"downloaded" | "queued", Manga_ProviderDownloadMap>
export type Manga_DownloadListItem = { mediaId: number; media?: AL_BaseManga; downloadData: Manga_ProviderDownloadMap }
