import { describe, expect, it } from "vitest"
import { MANGA_SETTINGS_ATOM_KEYS, MangaPageFit, MangaReadingDirection, MangaReadingMode } from "./manga-chapter-reader.atoms"
import { MANGA_READING_MODE_AUTO, MANGA_READER_DEFAULTS, readerSettingsOf, resolveReadingMode, shouldForceLandscape } from "./reader-mode"

describe("readerSettingsOf", () => {
    it("starts a manga without saved settings with the defaults, not with those of the last one", () => {
        expect(readerSettingsOf(undefined)).toEqual(MANGA_READER_DEFAULTS)
        expect(readerSettingsOf(undefined)[MANGA_SETTINGS_ATOM_KEYS.readingDirection]).toBe(MangaReadingDirection.LTR)
        expect(readerSettingsOf(undefined)[MANGA_SETTINGS_ATOM_KEYS.pageFit]).toBe(MangaPageFit.CONTAIN)
    })
    it("fills what an older entry does not know", () => {
        const saved = { [MANGA_SETTINGS_ATOM_KEYS.readingMode]: MangaReadingMode.PAGED, [MANGA_SETTINGS_ATOM_KEYS.pageGap]: false }
        expect(readerSettingsOf(saved)).toEqual({ ...MANGA_READER_DEFAULTS, ...saved })
        expect(readerSettingsOf({ [MANGA_SETTINGS_ATOM_KEYS.pageGap]: undefined })).toEqual(MANGA_READER_DEFAULTS)
    })
})

describe("resolveReadingMode", () => {
    it("leaves the explicit modes alone", () => {
        for (const mode of Object.values(MangaReadingMode)) {
            expect(resolveReadingMode(mode, { width: 1280, height: 800 })).toBe(mode)
        }
    })
    it("auto shows a double page in wide landscape", () => {
        expect(resolveReadingMode(MANGA_READING_MODE_AUTO, { width: 1280, height: 800 })).toBe(MangaReadingMode.DOUBLE_PAGE)
    })
    it("auto shows a single page in portrait, in a square window and in a narrow landscape window", () => {
        expect(resolveReadingMode(MANGA_READING_MODE_AUTO, { width: 800, height: 1280 })).toBe(MangaReadingMode.PAGED)
        expect(resolveReadingMode(MANGA_READING_MODE_AUTO, { width: 800, height: 800 })).toBe(MangaReadingMode.PAGED)
        expect(resolveReadingMode(MANGA_READING_MODE_AUTO, { width: 640, height: 360 })).toBe(MangaReadingMode.PAGED)
    })
})

describe("shouldForceLandscape", () => {
    it("only turns phones, only for the double page choice", () => {
        expect(shouldForceLandscape(MangaReadingMode.DOUBLE_PAGE, false)).toBe(true)
        expect(shouldForceLandscape(MangaReadingMode.DOUBLE_PAGE, true)).toBe(false)
        expect(shouldForceLandscape(MANGA_READING_MODE_AUTO, false)).toBe(false)
        expect(shouldForceLandscape(MangaReadingMode.PAGED, false)).toBe(false)
    })
})
