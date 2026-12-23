/*
 * page-trail.ts (H2-1): Back shows the pages in reverse order. Every page is one tab route, so a title opened from another
 * title's page takes over the same route with its own id. Two histories bring the earlier ids back:
 *   between pages   the tab navigator's own history (PAGE_BACK_BEHAVIOR), which keeps each visit with its params
 *   within a page   the trail: the ids shown on the page since it was opened (relations, recommendations)
 * A page left for another one keeps its trail with the visit, so Back into it still knows the titles before.
 * Pages without an id (Home, the lists, settings) stay in the history once, their last visit: taps back and forth on the
 * bottom bar are no way to walk back through (oncePerPage, use-tidy-history.ts).
 */

type HistoryItem = { key?: string, params?: { id?: unknown } | object }
const idOf = (item: HistoryItem) => (item.params as { id?: unknown } | undefined)?.id

/** "history" keeps each route once, so A > Studio > B dropped A; "fullHistory" keeps every visit with its params */
export const PAGE_BACK_BEHAVIOR = "fullHistory"

/** The history with only the last visit of the page just opened when it has no id; null when nothing goes */
export function oncePerPage<T extends HistoryItem>(history: readonly T[]): T[] | null {
    const last = history[history.length - 1]
    if (!last || idOf(last)) return null
    const kept = history.filter((item, index) => index === history.length - 1 || item.key !== last.key || !!idOf(item))
    return kept.length < history.length ? kept : null
}

/** How many titles the history holds: a page's place in it, which does not move when a page without an id goes (oncePerPage) */
export function titleDepth(history: readonly HistoryItem[] | undefined): number {
    return history?.filter(item => !!idOf(item)).length ?? 0
}

/** A page left for another one: its place in the tab history (titleDepth), the title it showed and the titles before it */
export type PageVisit = { depth: number, id: string, trail: readonly string[] }

/** The page went to the back; `now` is the history's titleDepth after that. Left with Back, the visit is over and forgotten. */
export function pageLeft(visits: readonly PageVisit[], visit: PageVisit, now: number): PageVisit[] {
    const before = visits.filter(other => other.depth < visit.depth)
    return now >= visit.depth ? [...before, visit] : before
}

/** The page came to the front at `depth` with `id`: the trail of the visit Back returned to, or an empty one when opened anew */
export function pageShown(visits: readonly PageVisit[], depth: number, id: string | null): { visits: PageVisit[], trail: string[] } {
    const visit = visits.find(other => other.depth === depth && other.id === id)
    return { visits: visits.filter(other => other.depth < depth), trail: [...visit?.trail ?? []] }
}
