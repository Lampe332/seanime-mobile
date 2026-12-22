import { withMediaProvider } from "@/main/onlinestream/_lib/onlinestream-provider-choice"

/** Browsing one installed source (Extensions > source > Browse) */
export type BrowseKind = "anime" | "manga"
export type BrowseTab = "popular" | "latest" | "search"
export type BrowseHit = { id: string; title: string; image?: string; imageHeaders?: Record<string, string>; year?: number }

/** Popular and Latest only exist on APK sources; Latest goes away once the source says it has none */
export function browseTabs(input: { apk: boolean; latestUnsupported: boolean }): BrowseTab[] {
    if (!input.apk) return ["search"]
    return input.latestUnsupported ? ["popular", "search"] : ["popular", "latest", "search"]
}

/** The tab after a change of source: the open one, or Popular when the new source is known to have no latest list */
export function tabForProvider(tab: BrowseTab, provider: string, withoutLatest: readonly string[]): BrowseTab {
    return tab === "latest" && withoutLatest.includes(provider) ? "popular" : tab
}

export type BrowseState = {
    hits: BrowseHit[]
    /** last page that arrived, 0 before the first */
    page: number
    hasNext: boolean
    status: "idle" | "loading" | "ready" | "error"
    error?: string
}

export const EMPTY_BROWSE: BrowseState = { hits: [], page: 0, hasNext: true, status: "idle" }

export function startPage(state: BrowseState): BrowseState {
    return { ...state, status: "loading", error: undefined }
}

/** Page 1 replaces the list; later pages append, dropping ids already shown (sources repeat hits across pages) */
export function appendPage(state: BrowseState, page: number, hits: BrowseHit[], hasNext: boolean): BrowseState {
    const base = page <= 1 ? [] : state.hits
    const seen = new Set(base.map(hit => hit.id))
    const fresh = hits.filter(hit => !seen.has(hit.id) && !!seen.add(hit.id))
    // a page with nothing new would load the same page forever
    const more = hasNext && (page <= 1 || fresh.length > 0)
    return { hits: [...base, ...fresh], page, hasNext: more, status: "ready" }
}

export function failPage(state: BrowseState, message: string): BrowseState {
    return { ...state, status: "error", error: message }
}

export function canLoadMore(state: BrowseState): boolean {
    return state.hasNext && state.status !== "loading" && state.status !== "error"
}

/** True once the scroll position is within `threshold` of the grid's end */
export function nearEnd(offsetY: number, viewportHeight: number, contentEnd: number, threshold = 600): boolean {
    return contentEnd > 0 && offsetY + viewportHeight >= contentEnd - threshold
}

/** Search answers of both kinds as grid hits, without duplicates; anime hits carry no image */
export function hitsOf(results: { id: string; title: string; image?: string; imageHeaders?: Record<string, string>; year?: number }[]): BrowseHit[] {
    const seen = new Set<string>()
    return results.filter(item => !!item.id && !seen.has(item.id) && !!seen.add(item.id))
        .map(item => ({ id: item.id, title: item.title, image: item.image || undefined, imageHeaders: item.imageHeaders, year: item.year }))
}

/** The stored per-media provider choice after mapping a hit, so the entry page opens on this source */
export function withMappedSource(kind: BrowseKind, byMedia: Record<string, string>, mediaId: number, provider: string): Record<string, string> {
    return kind === "anime" ? withMediaProvider(byMedia, mediaId, provider) : { ...byMedia, [String(mediaId)]: provider }
}

export function entryHref(kind: BrowseKind, mediaId: number): string {
    return kind === "anime" ? `/entry?id=${mediaId}&tab=onlinestream` : `/manga/entry?id=${mediaId}`
}

export type BrowseOption = { provider: string; name: string }

/** Route params from the extension screens; `options` lists the other sources of one APK package */
export function browseParams(input: { provider?: string; kind?: string; apk?: string; name?: string; options?: string }) {
    let options: BrowseOption[] = []
    try {
        const parsed: unknown = input.options ? JSON.parse(input.options) : []
        if (Array.isArray(parsed)) {
            options = (parsed as { provider?: unknown; name?: unknown }[])
                .filter(o => typeof o?.provider === "string" && typeof o?.name === "string")
                .map(o => ({ provider: String(o.provider), name: String(o.name) }))
        }
    } catch {
        options = []
    }
    return {
        provider: input.provider ?? "",
        kind: (input.kind === "manga" ? "manga" : "anime") as BrowseKind,
        apk: input.apk === "1",
        name: input.name ?? input.provider ?? "",
        options,
    }
}

export function browseHref(input: { provider: string; kind: BrowseKind; apk: boolean; name: string; options?: BrowseOption[] }): string {
    const query = [
        `provider=${encodeURIComponent(input.provider)}`,
        `kind=${input.kind}`,
        `apk=${input.apk ? "1" : "0"}`,
        `name=${encodeURIComponent(input.name)}`,
    ]
    if (input.options && input.options.length > 1) query.push(`options=${encodeURIComponent(JSON.stringify(input.options))}`)
    return `/source-browse?${query.join("&")}`
}
