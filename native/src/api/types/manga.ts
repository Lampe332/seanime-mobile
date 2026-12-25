import type { AnilistManga, ListStatus } from "./anilist"
import type { Numbers, Row, Texts } from "./base"
import type { AnimeListState } from "./library"

// Entries and collections

export type MangaListState = AnimeListState
export type MangaEntry = { mediaId: number; media?: AnilistManga; listData?: MangaListState }
export type MangaShelfEntry = MangaEntry
export type MangaShelfList = {
    type?: ListStatus
    status?: ListStatus
    entries?: MangaShelfEntry[]
}
export type MangaShelf = { lists?: MangaShelfList[] }

// Chapters and pages

export type MangaMatch = Texts<"provider" | "id" | "title"> & {
    synonyms?: string[]
    year?: number
    image?: string
    imageHeaders?: Record<string, string>
    searchRating?: number
}

export type SourceChapter = Texts<"provider" | "id" | "url" | "title" | "chapter">
    & Partial<Texts<"scanlator" | "language" | "updatedAt">>
    & { index: number; rating?: number }

export type MangaChapters = { mediaId: number; provider: string; chapters?: SourceChapter[] }

export type MangaPages = Texts<"provider" | "chapterId"> & {
    mediaId: number
    isDownloaded: boolean
    pages?: (Texts<"provider" | "url"> & { index: number; headers?: Record<string, string> })[]
    pageDimensions?: Record<number, Numbers<"width" | "height">>
}

export type LatestChapterNumber = Texts<"provider" | "scanlator" | "language"> & { number: number }

// Source per manga

export type MangaEntryPreference = {
    provider: string
    filters?: Record<string, { scanlators?: string[]; language: string }>
}
export type MangaPreferences = { entries?: Record<number, MangaEntryPreference> }
export type MangaMatchAnswer = { mangaId?: string }
export type MangaMatchPreview = { chapterCount: number; latest: string; languages?: string[]; scanlators?: string[] }

type SourceChange = { mediaId: number } & Texts<"title" | "kind">

export type MangaSourceRefresh = Numbers<"current" | "total"> & {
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

export type ChapterDownloadId = { mediaId: number } & Texts<"provider" | "chapterId" | "chapterNumber">
export type QueuedChapter = Row<ChapterDownloadId & { status: string; pageData?: string[] }>
export type ChaptersBySource = Record<string, Texts<"chapterId" | "chapterNumber">[]>
export type MangaDownloadStatus = Record<"downloaded" | "queued", ChaptersBySource>
export type DownloadedManga = { mediaId: number; media?: AnilistManga; downloadData: ChaptersBySource }
