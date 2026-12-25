import type { ThemeSettings } from "@/api/types"
import { APPEARANCE_FIRST_START, APPEARANCE_SHAPE } from "@/core"
import { useServerStatus } from "@/state/use-server-status"
import React from "react"

type ThemeValues = Omit<ThemeSettings, "id">

export type ThemeSettingsHook = { hasCustomBackgroundColor: boolean } & ThemeValues

/** The core's look of a new installation, with the values the screens use where the core stores an empty one */
export const THEME_DEFAULT_VALUES = {
    ...APPEARANCE_SHAPE,
    ...APPEARANCE_FIRST_START,
    backgroundColor: "#070707",
    accentColor: "#6152df",
    sidebarBackgroundColor: "#070707",
    unpinnedMenuItems: [],
    libraryScreenBannerType: "dynamic",
    libraryScreenCustomBannerPosition: "50% 50%",
    libraryScreenCustomBannerOpacity: 100,
    libraryScreenCustomBackgroundOpacity: 10,
    continueWatchingDefaultSorting: "AIRDATE_DESC",
    animeLibraryCollectionDefaultSorting: "TITLE",
    mangaLibraryCollectionDefaultSorting: "TITLE",
    animeEntryScreenLayout: "stacked",
    mediaPageBannerType: "default",
    mediaPageBannerSize: "default",
    mediaPageBannerInfoBoxSize: "fluid",
} as unknown as ThemeValues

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
