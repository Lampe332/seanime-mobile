import { expect, it, vi } from "vitest"
import { episodeSpoilerState, getSpoilerFreeAnimeImage } from "./anime-spoilers"
import { resolveThemeSettings, THEME_DEFAULT_VALUES } from "./theme-hooks"

vi.mock("@/main/_hooks/use-server-status", () => ({ useServerStatus: () => undefined }))

it("falls back to the defaults for what is missing or unusable", () => {
    expect(resolveThemeSettings(null)).toEqual({ ...THEME_DEFAULT_VALUES, showEpisodeCardAnimeInfo: true, hasCustomBackgroundColor: false })
    const theme = resolveThemeSettings({
        backgroundColor: "#111111", accentColor: "", libraryScreenCustomBannerOpacity: NaN, hideAnimeSpoilerTitles: false,
        mediaPageBannerInfoBoxSize: "boxed", unpinnedMenuItems: ["library", "manga"],
    })
    expect(theme).toMatchObject({
        backgroundColor: "#111111", hasCustomBackgroundColor: true, accentColor: "#6152df", libraryScreenCustomBannerOpacity: 100,
        hideAnimeSpoilerTitles: false, mediaPageBannerInfoBoxSize: "fluid", unpinnedMenuItems: ["manga"],
    })
})

it("hides the episodes after the progress", () => {
    const settings = { ...THEME_DEFAULT_VALUES, hideAnimeSpoilers: true, hideAnimeSpoilerSkipNextEpisode: true }
    const isSpoiler = (episodeNumber: number, shown = {}) => episodeSpoilerState(settings, { mediaId: 1, episodeNumber, watchedProgress: 3 }, shown).isSpoiler
    expect([isSpoiler(4), isSpoiler(5), isSpoiler(5, { 1: true })]).toEqual([false, true, false])
    expect(episodeSpoilerState(settings, { spoilerActive: true, spoilerMode: "replace" }, {}))
        .toEqual({ isSpoiler: true, blurImage: false, replaceImage: true, blurTitle: false, hideFileName: true })
})

it("takes the first picture of the anime", () => {
    expect(getSpoilerFreeAnimeImage({ bannerImage: "b", coverImage: { large: "l" } }, null)).toBe("b")
    expect(getSpoilerFreeAnimeImage({ coverImage: { large: "l" } })).toBe("l")
    expect(getSpoilerFreeAnimeImage(null, "")).toBeUndefined()
})
