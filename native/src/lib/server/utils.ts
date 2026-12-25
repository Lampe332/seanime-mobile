import type { Translate } from "@/lib/language/app-language"
import capitalize from "lodash/capitalize"

type Titles = Record<string, string | undefined>

const sharedTitles = (t: Translate): Titles => ({
    PLANNING: t("Planning", "Geplant"),
    PAUSED: t("Paused", "Pausiert"),
    COMPLETED: t("Completed", "Abgeschlossen"),
    DROPPED: t("Dropped", "Abgebrochen"),
})

const titleOf = (titles: Titles, type: string | undefined) => titles[type ?? ""] ?? capitalize(type)

export function getLibraryCollectionTitle(type: string | undefined, t: Translate): string {
    return titleOf({
        ...sharedTitles(t),
        CURRENT: t("Currently watching", "Schaue ich gerade"),
        REPEATING: t("Rewatching", "Schaue erneut"),
    }, type)
}

export function getMangaCollectionTitle(type: string | undefined, t: Translate): string {
    return titleOf({
        ...sharedTitles(t),
        CURRENT: t("Currently reading", "Lese ich gerade"),
        REPEATING: t("Rereading", "Lese erneut"),
    }, type)
}

/** Ids from here on belong to custom source extensions, AniList's are below */
const FIRST_CUSTOM_SOURCE_ID = 0x80000000

export function isCustomSource(mId: number | null | undefined): boolean {
    return (mId ?? 0) >= FIRST_CUSTOM_SOURCE_ID
}

/** The media's own page: a custom source stores "ext_custom_source_<extension>|END|<address>" */
export function getCustomSourceMediaSiteUrl(m: { siteUrl?: string } | null | undefined): string | null {
    if (!m?.siteUrl) return null
    const stored = m.siteUrl.replace("ext_custom_source_", "")
    return stored.split("|END|")[1] ?? stored
}
