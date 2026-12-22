import { MANGA_SETTINGS_ATOM_KEYS, MangaPageFit, MangaPageStretch, MangaReadingDirection, MangaReadingMode } from "@/main/manga/_lib/manga-chapter-reader.atoms"

/** The reader settings kept per manga, as a manga starts with them (the start values of their atoms) */
export const MANGA_READER_DEFAULTS = {
    [MANGA_SETTINGS_ATOM_KEYS.readingDirection]: MangaReadingDirection.LTR,
    [MANGA_SETTINGS_ATOM_KEYS.readingMode]: MangaReadingMode.LONG_STRIP,
    [MANGA_SETTINGS_ATOM_KEYS.pageFit]: MangaPageFit.CONTAIN,
    [MANGA_SETTINGS_ATOM_KEYS.pageStretch]: MangaPageStretch.NONE,
    [MANGA_SETTINGS_ATOM_KEYS.pageGap]: true,
    [MANGA_SETTINGS_ATOM_KEYS.pageGapShadow]: true,
    [MANGA_SETTINGS_ATOM_KEYS.doublePageOffset]: 0,
    [MANGA_SETTINGS_ATOM_KEYS.overflowPageContainerWidth]: 50,
}

/** What a manga is read with: its saved settings, the defaults for the rest. The atoms still hold those of the manga read before. */
export function readerSettingsOf(saved: Record<string, any> | undefined): Record<string, any> {
    const settings: Record<string, any> = { ...MANGA_READER_DEFAULTS }
    for (const key of Object.keys(settings)) if (saved?.[key] !== undefined) settings[key] = saved[key]
    return settings
}

/** Reading mode value of the tablet option: double page when the window is wide landscape, else single page. Never part of MangaReadingMode (the "m" key cycles those). */
export const MANGA_READING_MODE_AUTO = "auto"

/** Window width from which a landscape window has room for two pages. */
export const AUTO_DOUBLE_PAGE_MIN_WIDTH = 700

/** The mode the reader lays out for the chosen one; "auto" follows the current window size. */
export function resolveReadingMode(mode: string, viewport: { width: number, height: number }) {
    if (mode !== MANGA_READING_MODE_AUTO) return mode
    return viewport.width > viewport.height && viewport.width >= AUTO_DOUBLE_PAGE_MIN_WIDTH
        ? MangaReadingMode.DOUBLE_PAGE
        : MangaReadingMode.PAGED
}

/** Whether opening the reader turns the phone to landscape: only for an explicit double page choice on a phone. */
export function shouldForceLandscape(mode: string, isTablet: boolean) {
    return !isTablet && mode === MangaReadingMode.DOUBLE_PAGE
}
