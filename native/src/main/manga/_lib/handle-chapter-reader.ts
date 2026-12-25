import type { AnilistManga, MangaChapters, MangaListState, MangaPages } from "@/api/types"
import { useFocusEffect } from "expo-router"
import { atom, useAtom, useAtomValue, useSetAtom, useStore } from "jotai"
import { useCallback, useEffect, useMemo } from "react"
import { useWindowDimensions } from "react-native"
import { buildPaginationMap, clampMangaPageZoom, getAdjacentChapter, mapIndexForPage, type SelectedChapter } from "./chapter-reader"
import { useMangaEntryDownloadedChapters } from "./handle-manga-downloads"
import {
    mangaCurrentPageIndexAtom,
    mangaCurrentSpreadIndexAtom,
    mangaDoublePageOffsetAtom,
    mangaPageZoomAtom,
    mangaSpreadsAtom,
    mangaReadingModeAtom,
    MANGA_PAGE_ZOOM_DEFAULT,
} from "./manga-chapter-reader.atoms"
import { resolveReadingMode } from "./reader-mode"

// --- what is read

/** Set opens the reader, undefined closes it. Not stored: the reader would open by itself at the next start */
export const mangaSelectedChapterAtom = atom<SelectedChapter | undefined>(undefined)

export type MangaReaderSource = {
    entry: { mediaId: number, media?: AnilistManga, listData?: MangaListState }
    chapterContainer: MangaChapters
}

export const mangaReaderSourceAtom = atom<MangaReaderSource | null>(null)

/** The reader sits once in the main layout: the screen in front tells it the manga, covered ones stay mounted and keep quiet */
export function useMangaReaderSource(source: MangaReaderSource | null) {
    const setSource = useSetAtom(mangaReaderSourceAtom)
    useFocusEffect(useCallback(() => {
        if (source) setSource(source)
    }, [source, setSource]))
}

export function useHandleChapterPagination(mId: number | null | undefined, chapterContainer: MangaChapters | undefined) {
    const [current, setCurrent] = useAtom(mangaSelectedChapterAtom)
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

export function useHandleChapterPageStatus(pageContainer: MangaPages | undefined) {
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
    const mode = useAtomValue(mangaReadingModeAtom)
    const { width, height } = useWindowDimensions()
    return resolveReadingMode(mode, { width, height })
}

export function useHydrateMangaPaginationMap(pageContainer?: MangaPages, measured?: Record<number, { width: number, height: number }>) {
    const store = useStore()
    const mode = useEffectiveReadingMode()
    const offset = useAtomValue(mangaDoublePageOffsetAtom)
    const chapter = useAtomValue(mangaSelectedChapterAtom)

    // as text: a loaded page whose size changes no pair must not set anything, the zoom would jump back
    const layout = useMemo(() => {
        const { pages, pageDimensions } = pageContainer ?? {}
        return pages?.length ? JSON.stringify(buildPaginationMap(pages, pageDimensions, mode, offset, measured)) : null
    }, [pageContainer, mode, offset, measured])

    useEffect(() => {
        if (!layout) return
        const map = JSON.parse(layout) as Record<number, number[]>
        store.set(mangaSpreadsAtom, map)
        // read here, not subscribed: turning a page is no reason to build again
        store.set(mangaCurrentSpreadIndexAtom, mapIndexForPage(map, store.get(mangaCurrentPageIndexAtom)))
    }, [layout, chapter?.mediaId, chapter?.provider, chapter?.chapterId, store])
}

// --- zoom

export function useMangaPageZoomControls() {
    const [pageZoom, storeZoom] = useAtom(mangaPageZoomAtom)
    const setZoom = useCallback((value: number | ((previous: number) => number)) => {
        storeZoom(previous => clampMangaPageZoom(typeof value === "function" ? value(previous) : value))
    }, [storeZoom])
    const resetZoom = useCallback(() => setZoom(MANGA_PAGE_ZOOM_DEFAULT), [setZoom])
    return { pageZoom, setZoom, resetZoom }
}
