/*
 * The title of the entry the user matched by hand. The core keeps only the source's id of the entry (often an opaque
 * Base64 string), so the app remembers the title it showed when the match was made, per source and manga.
 */

export type MatchedTitles = Record<string, { mangaId: string, title: string }>

function keyOf(provider: string, mediaId: number) {
    return `${provider}:${mediaId}`
}

/** The remembered title of the current match; null when none was kept or the match changed since */
export function matchedTitleOf(titles: MatchedTitles, provider: string | null | undefined, mediaId: number, mangaId: string | null | undefined): string | null {
    if (!provider || !mangaId) return null
    const kept = titles[keyOf(provider, mediaId)]
    return kept?.mangaId === mangaId && kept.title.trim() ? kept.title.trim() : null
}

/** The titles with this match's title kept */
export function withMatchedTitle(titles: MatchedTitles, provider: string, mediaId: number, mangaId: string, title: string): MatchedTitles {
    return { ...titles, [keyOf(provider, mediaId)]: { mangaId, title } }
}
