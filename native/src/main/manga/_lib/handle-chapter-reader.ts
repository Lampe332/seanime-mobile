import type { AL_BaseManga, Manga_ChapterContainer, Manga_EntryListData, Manga_PageContainer } from "@/api/types"
import { useFocusEffect } from "expo-router"
import { atom, useAtom, useAtomValue, useSetAtom, useStore } from "jotai"
import { useCallback, useEffect, useMemo } from "react"
import { useWindowDimensions } from "react-native"
import { buildPaginationMap, clampMangaPageZoom, getAdjacentChapter, mapIndexForPage, type MangaReader_SelectedChapter } from "./chapter-reader"
import { useMangaEntryDownloadedChapters } from "./handle-manga-downloads"
import {
    __manga_currentPageIndexAtom,
    __manga_currentPaginationMapIndexAtom,
    __manga_doublePageOffsetAtom,
    __manga_pageZoomAtom,
    __manga_paginationMapAtom,
    __manga_readingModeAtom,
    MANGA_PAGE_ZOOM_DEFAULT,
} from "./manga-chapter-reader.atoms"
import { resolveReadingMode } from "./reader-mode"

// --- what is read

/** Set opens the reader, undefined closes it. Not stored: the reader would open by itself at the next start */
export const __manga_selectedChapterAtom = atom<MangaReader_SelectedChapter | undefined>(undefined)

export type MangaReaderSource = {
    entry: { mediaId: number, media?: AL_BaseManga, listData?: Manga_EntryListData }
    chapterContainer: Manga_ChapterContainer
}

export const __manga_readerSourceAtom = atom<MangaReaderSource | null>(null)

/** The reader sits once in the main layout: the screen in front tells it the manga, covered ones stay mounted and keep quiet */
export function useMangaReaderSource(source: MangaReaderSource | null) {
    const setSource = useSetAtom(__manga_readerSourceAtom)
    useFocusEffect(useCallback(() => {
        if (source) setSource(source)
    }, [source, setSource]))
}

export function useHandleChapterPagination(mId: number | null | undefined, chapterContainer: Manga_ChapterContainer | undefined) {
    const [current, setCurrent] = useAtom(__manga_selectedChapterAtom)
    const downloaded = useMangaEntryDownloadedChapters()

    const [previousChapter, nextChapter] = useMemo(
        () => (["previous", "next"] as const).map(dir => getAdjacentChapter(dir, current, downloaded, chapterContainer, mId)),
        [current, downloaded, chapterContainer, mId],
    )
    const goToChapter = useCallback((dir: "previous" | "next") => {
        const target = dir === "next" ? nextChapter : previousChapter
        if (target) setCurrent(target)
    }, [previousChapter, nextChapter, setCurrent])

    return { previousChapter, nextChapter, goToChapter }
}

// --- pages

const loadedPagesAtom = atom<number[]>([])

export function useHandleChapterPageStatus(pageContainer: Manga_PageContainer | undefined) {
    const setLoadedPages = useSetAtom(loadedPagesAtom)
    const chapterId = pageContainer?.chapterId
    useEffect(() => setLoadedPages([]), [chapterId, setLoadedPages])

    const handlePageLoad = useCallback((pageIndex: number) => {
        setLoadedPages(pages => pages.includes(pageIndex) ? pages : [...pages, pageIndex])
    }, [setLoadedPages])
    return { handlePageLoad }
}

/** "auto" follows rotation and split screen */
export function useEffectiveReadingMode() {
    const mode = useAtomValue(__manga_readingModeAtom)
    const { width, height } = useWindowDimensions()
    return resolveReadingMode(mode, { width, height })
}

export function useHydrateMangaPaginationMap(pageContainer?: Manga_PageContainer, measured?: Record<number, { width: number, height: number }>) {
    const store = useStore()
    const mode = useEffectiveReadingMode()
    const offset = useAtomValue(__manga_doublePageOffsetAtom)
    const chapter = useAtomValue(__manga_selectedChapterAtom)

    // as text: a loaded page whose size changes no pair must not set anything, the zoom would jump back
    const layout = useMemo(() => {
        const { pages, pageDimensions } = pageContainer ?? {}
        return pages?.length ? JSON.stringify(buildPaginationMap(pages, pageDimensions, mode, offset, measured)) : null
    }, [pageContainer, mode, offset, measured])

    useEffect(() => {
        if (!layout) return
        const map = JSON.parse(layout) as Record<number, number[]>
        store.set(__manga_paginationMapAtom, map)
        // read here, not subscribed: turning a page is no reason to build again
        store.set(__manga_currentPaginationMapIndexAtom, mapIndexForPage(map, store.get(__manga_currentPageIndexAtom)))
    }, [layout, chapter?.mediaId, chapter?.provider, chapter?.chapterId, store])
}

// --- zoom

export function useMangaPageZoomControls() {
    const [pageZoom, storeZoom] = useAtom(__manga_pageZoomAtom)
    const setZoom = useCallback((value: number | ((previous: number) => number)) => {
        storeZoom(previous => clampMangaPageZoom(typeof value === "function" ? value(previous) : value))
    }, [storeZoom])
    const resetZoom = useCallback(() => setZoom(MANGA_PAGE_ZOOM_DEFAULT), [setZoom])
    return { pageZoom, setZoom, resetZoom }
}
