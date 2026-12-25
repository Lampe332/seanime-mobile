import type { Models_Theme } from "@/api/generated/types"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import React from "react"

type ThemeValues = Omit<Models_Theme, "id">

export type ThemeSettingsHook = { hasCustomBackgroundColor: boolean } & ThemeValues

export const THEME_DEFAULT_VALUES: ThemeValues = {
    // colours and page backgrounds
    enableColorSettings: false,
    backgroundColor: "#070707",
    accentColor: "#6152df",
    sidebarBackgroundColor: "#070707",
    enableBlurringEffects: false,
    customCSS: "",
    mobileCustomCSS: "",
    // navigation
    expandSidebarOnHover: false,
    hideTopNavbar: false,
    disableSidebarTransparency: false,
    unpinnedMenuItems: [],
    // library
    libraryScreenBannerType: "dynamic",
    libraryScreenCustomBannerImage: "",
    libraryScreenCustomBannerPosition: "50% 50%",
    libraryScreenCustomBannerOpacity: 100,
    libraryScreenCustomBackgroundImage: "",
    libraryScreenCustomBackgroundOpacity: 10,
    libraryScreenCustomBackgroundBlur: "",
    disableLibraryScreenGenreSelector: false,
    continueWatchingDefaultSorting: "AIRDATE_DESC",
    animeLibraryCollectionDefaultSorting: "TITLE",
    mangaLibraryCollectionDefaultSorting: "TITLE",
    groupSeriesInLists: false,
    // media pages
    animeEntryScreenLayout: "stacked",
    mediaPageBannerType: "default",
    mediaPageBannerSize: "default",
    mediaPageBannerInfoBoxSize: "fluid",
    enableMediaPageBlurredBackground: false,
    // cards
    enableMediaCardBlurredBackground: false,
    showAnimeUnwatchedCount: false,
    showMangaUnreadCount: true,
    smallerEpisodeCarouselSize: false,
    disableCarouselAutoScroll: false,
    useLegacyEpisodeCard: false,
    showEpisodeCardAnimeInfo: false,
    hideEpisodeCardDescription: false,
    hideDownloadedEpisodeCardFilename: false,
    // spoilers
    hideAnimeSpoilers: false,
    hideAnimeSpoilerThumbnails: true,
    hideAnimeSpoilerTitles: true,
    hideAnimeSpoilerDescriptions: true,
    hideAnimeSpoilerSkipNextEpisode: false,
}

/** Menu entries that cannot be unpinned any more, still found in old settings */
const ALWAYS_PINNED = ["anilist", "nakama", "library"]

function isUsable(value: unknown, fallback: unknown): boolean {
    if (Array.isArray(fallback)) return Array.isArray(value)
    if (typeof value !== typeof fallback || Number.isNaN(value)) return false
    // an empty text is a field never filled in, unless empty is its default
    return value !== "" || fallback === ""
}

/** The saved appearance with a default for everything missing or unusable */
export function resolveThemeSettings(saved: Partial<ThemeValues> | null | undefined): ThemeSettingsHook {
    const stored: Record<string, unknown> = saved ?? {}
    const values = Object.fromEntries(
        Object.entries(THEME_DEFAULT_VALUES).map(([field, fallback]) => [field, isUsable(stored[field], fallback) ? stored[field] : fallback]),
    ) as ThemeValues

    return {
        ...values,
        mediaPageBannerInfoBoxSize: "fluid",
        showEpisodeCardAnimeInfo: true,
        unpinnedMenuItems: values.unpinnedMenuItems?.filter(item => !ALWAYS_PINNED.includes(item)),
        hasCustomBackgroundColor: !!saved?.backgroundColor && saved.backgroundColor !== THEME_DEFAULT_VALUES.backgroundColor,
    }
}

export function useThemeSettings(): ThemeSettingsHook {
    const saved = useServerStatus()?.themeSettings
    return React.useMemo(() => resolveThemeSettings(saved), [saved])
}
