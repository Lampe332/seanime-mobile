import { atomWithStorage } from "@/lib/storage"
import { atom } from "jotai"

// ---- Choices ----

export const MangaReadingDirection = { LTR: "ltr", RTL: "rtl" }
export const MangaReadingMode = { LONG_STRIP: "long-strip", PAGED: "paged", DOUBLE_PAGE: "double-page" }
export const MangaPageFit = { CONTAIN: "contain", LARGER: "larger", COVER: "cover", TRUE_SIZE: "true-size" }
export const MangaPageStretch = { NONE: "none", STRETCH: "stretch" }
export type MangaReaderBackground = "black" | "gray" | "white"

export const MANGA_PAGE_ZOOM_MIN = 0.5
export const MANGA_PAGE_ZOOM_MAX = 3
export const MANGA_PAGE_ZOOM_STEP = 0.1
export const MANGA_PAGE_ZOOM_DEFAULT = 1

// ---- The open chapter ----

export const __manga_currentPageIndexAtom = atom(0)
/** Position in the pagination map (paged modes) */
export const __manga_currentPaginationMapIndexAtom = atom(0)
/** Screen → the pages it shows */
export const __manga_paginationMapAtom = atom<Record<number, number[]>>({})
export const __manga_hiddenBarAtom = atom(false)
export const __manga_pageZoomAtom = atom(MANGA_PAGE_ZOOM_DEFAULT)
export const __manga_isLastPageAtom = atom(false)

// ---- Settings ----

/** Storage keys of the settings a manga can have its own values for. If their meaning ever changes, add "-vx"; otherwise never touch them. */
export const MANGA_SETTINGS_ATOM_KEYS = {
    readingMode: "sea-manga-reading-mode",
    readingDirection: "sea-manga-reading-direction",
    pageFit: "sea-manga-page-fit",
    pageStretch: "sea-manga-page-stretch",
    pageGap: "sea-manga-page-gap",
    pageGapShadow: "sea-manga-page-gap-shadow",
    doublePageOffset: "sea-manga-double-page-offset",
    overflowPageContainerWidth: "sea-manga-overflow-page-container-width",
}

/** media id → its own values by storage key */
export const __manga_entryReaderSettings = atomWithStorage<Record<string, Record<string, any>>>("sea-manga-entry-reader-settings", {})

export const __manga_readingModeAtom = atomWithStorage<string>(MANGA_SETTINGS_ATOM_KEYS.readingMode, MangaReadingMode.LONG_STRIP)
export const __manga_readingDirectionAtom = atomWithStorage<string>(MANGA_SETTINGS_ATOM_KEYS.readingDirection, MangaReadingDirection.LTR)
export const __manga_pageFitAtom = atomWithStorage<string>(MANGA_SETTINGS_ATOM_KEYS.pageFit, MangaPageFit.CONTAIN)
export const __manga_pageStretchAtom = atomWithStorage<string>(MANGA_SETTINGS_ATOM_KEYS.pageStretch, MangaPageStretch.NONE)
export const __manga_pageGapAtom = atomWithStorage<boolean>(MANGA_SETTINGS_ATOM_KEYS.pageGap, true)
export const __manga_pageGapShadowAtom = atomWithStorage<boolean>(MANGA_SETTINGS_ATOM_KEYS.pageGapShadow, true)
export const __manga_doublePageOffsetAtom = atomWithStorage<number>(MANGA_SETTINGS_ATOM_KEYS.doublePageOffset, 0)
export const __manga_pageOverflowContainerWidthAtom = atomWithStorage<number>(MANGA_SETTINGS_ATOM_KEYS.overflowPageContainerWidth, 50)

export const __manga_keepScreenOnAtom = atomWithStorage<boolean>("sea-manga-keep-screen-on", true)
export const __manga_readerBackgroundAtom = atomWithStorage<MangaReaderBackground>("sea-manga-reader-background", "black")
export const __manga_readerBrightnessAtom = atomWithStorage<number>("sea-manga-reader-brightness", 100)
export const __manga_tapToggleControlsAtom = atomWithStorage<boolean>("sea-manga-tap-toggle-controls", true)
export const __manga_autoHideControlsAtom = atomWithStorage<boolean>("sea-manga-auto-hide-controls", false)

// ---- Where reading stopped ----

export type MangaReaderResumeLocation = {
    chapterId: string
    provider: string
    pageIndex: number
    /** ms */
    updatedAt: number
    /** As the list names it, for the history; older entries have none */
    chapterNumber?: string
}

export const MANGA_READER_RESUME_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000
const MAX_RESUME_LOCATIONS = 250

export const __manga_resumeLocationsAtom = atomWithStorage<Record<string, MangaReaderResumeLocation>>("sea-manga-resume-locations", {})

const isText = (value: unknown) => typeof value === "string" && !!value

/** Drops broken and old places and keeps the newest ones. The same object when all may stay, or storing the result would never end. */
export function cleanupMangaResumeLocations(locations: Record<string, MangaReaderResumeLocation>): Record<string, MangaReaderResumeLocation> {
    const oldest = Date.now() - MANGA_READER_RESUME_MAX_AGE_MS
    const all = Object.entries(locations)
    const kept = all
        .filter(([mediaId, place]) => mediaId && isText(place?.chapterId) && isText(place.provider)
            && Number.isInteger(place.pageIndex) && place.pageIndex >= 0
            && Number.isFinite(place.updatedAt) && place.updatedAt >= oldest)
        .sort(([, a], [, b]) => b.updatedAt - a.updatedAt)
        .slice(0, MAX_RESUME_LOCATIONS)
    return kept.length === all.length ? locations : Object.fromEntries(kept)
}
