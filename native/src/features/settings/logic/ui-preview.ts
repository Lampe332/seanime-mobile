import type { UiPart, UiParts } from "@/lib/theme/ui-settings"

/*
 * R22: the live preview in Settings → UI shows the app's real pages, scaled down. Pure rules here, the view in
 * settings/_components/ui-live-preview.tsx.
 */

export type PreviewPage = "home" | "anime" | "lists"
export const PREVIEW_PAGES: readonly PreviewPage[] = ["home", "anime", "lists"]

type ContinueItem = { baseAnime?: { id?: number | null } | null } | null | undefined
type CollectionList = { type?: string | null, entries?: ({ mediaId?: number | null } | null)[] | null } | null | undefined

/** The anime page's title: the first of Continue watching (library, then streaming), else the first one Watching; null without any */
export function previewAnimeId(collection: {
    continueWatchingList?: ContinueItem[] | null
    stream?: { continueWatchingList?: ContinueItem[] | null } | null
    lists?: CollectionList[] | null
} | null | undefined): number | null {
    if (!collection) return null
    const next = [...(collection.continueWatchingList ?? []), ...(collection.stream?.continueWatchingList ?? [])]
        .map(item => item?.baseAnime?.id).find(id => typeof id === "number" && id !== 0)
    if (next != null) return next
    const watching = (collection.lists ?? []).find(list => list?.type === "CURRENT")
    const first = (watching?.entries ?? []).map(entry => entry?.mediaId).find(id => typeof id === "number" && id !== 0)
    return first ?? null
}

/** The pages render only while Settings shows, the app is in front and the area has come in (no cost while opening it) */
export function previewLive({ focused, appActive, entered }: { focused: boolean, appActive: boolean, entered: boolean }): boolean {
    return focused && appActive && entered
}

/** Where a part can be seen; null for the parts every page shows (bar, accent) or none of the three (player, discover) */
const PART_PAGE: Partial<Record<UiPart, PreviewPage>> = {
    "home-header": "home",
    "home-rows": "home",
    "cards": "home",
    "anime-header": "anime",
    "episode-list": "anime",
    "lists": "lists",
}

/** The page to show after the parts changed: one changed part that lives on another page brings that page; else it stays */
export function pageForChangedParts(prev: UiParts, next: UiParts, current: PreviewPage, animeShown: boolean): PreviewPage {
    const changed = (Object.keys(next) as UiPart[]).filter(part => prev[part] !== next[part])
    if (changed.length !== 1) return current
    const page = PART_PAGE[changed[0]]
    if (!page || (page === "anime" && !animeShown)) return current
    return page
}

/** The page a link or a search hit opens with its group ("Anime page"): the one named like it, null for the other groups */
export function pageForGroup(group: string | undefined, titles: Record<PreviewPage, string>): PreviewPage | null {
    return PREVIEW_PAGES.find(page => titles[page] === group) ?? null
}

/** The scaled page's box: the real window scaled to the card's width */
export function previewBox(cardWidth: number, window: { width: number, height: number }): { scale: number, height: number } {
    const scale = window.width > 0 ? cardWidth / window.width : 0
    return { scale, height: Math.round(window.height * scale) }
}

/** R22b: the path the shown page has in the app; Home and My lists are tab roots (avatar, no Back), the anime page is not */
export function previewPathname(page: PreviewPage): string {
    return page === "home" ? "/" : page === "lists" ? "/lists" : "/entry"
}

type Insets = { top: number, right: number, bottom: number, left: number }

/** R22b: the insets a page in the preview gets: the status bar's height on top when the settings' own inset lacks it */
export function previewInsets(own: Insets, statusBar: number | null | undefined): Insets {
    const bar = typeof statusBar === "number" && Number.isFinite(statusBar) && statusBar > 0 ? statusBar : 0
    return own.top >= bar ? own : { ...own, top: bar }
}
