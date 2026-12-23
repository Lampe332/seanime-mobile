/*
 * The titles of an AniList list answer (list-anime, list-manga) and the state a row of them shows. A failed or broken
 * answer must show as an error with Reload, never as "nothing here": a user once saw Top anime / Top manga simply empty.
 */

type MediaPageAnswer<T> = { Page?: { media?: (T | null | undefined)[] | null } | null } | null | undefined

/** AniList's stand-in for a title that has no cover yet (…/cover/medium/default.jpg) */
const withoutCover = (media: unknown) => /\/default\.(?:jpg|png)$/.test((media as { coverImage?: { large?: string | null } | null }).coverImage?.large ?? "")

/**
 * The titles of the answer; undefined when the answer is broken (null, e.g. turned into null by a plugin, or without
 * a Page). The core always answers with a Page, also when AniList finds nothing. Titles without a cover come last:
 * AniList's "NO IMAGE" stood first in "Trending now".
 */
export function mediaPage<T>(data: MediaPageAnswer<T>): T[] | undefined {
    if (!data || typeof data !== "object" || !data.Page || typeof data.Page !== "object") return undefined
    const media = Array.isArray(data.Page.media) ? data.Page.media : []
    const titles = media.filter((m): m is T => !!m)
    return [...titles.filter(m => !withoutCover(m)), ...titles.filter(withoutCover)]
}

export type ListRowState = "loading" | "error" | "empty" | "items"

/** Which state a row shows: a failed request or a broken answer is an error, only a whole answer without titles is empty. */
export function listRowState(query: { data: unknown, isError: boolean, isFetching: boolean }, items: unknown[] | undefined): ListRowState {
    if (query.data === undefined) return query.isError && !query.isFetching ? "error" : "loading"
    if (items === undefined) return query.isFetching ? "loading" : "error"
    return items.length ? "items" : "empty"
}
