// eigene Regel, gemessen am 01.01.2027: beim Kaltstart fragt der Rahmen rund 25 Dinge zugleich, Home wartet auf eines

/*
 * The order of the requests at the app's start. The frame asks for everything it needs at once, and the core answers
 * all of it on the screens' thread: Home's library came after 2 s, last of some 25 answers. What no first screen shows
 * waits until the library is answered. A page of a title needs its sources, so its request ends the wait too.
 */

const FIRST = "GET /api/v1/library/collection"
const TITLE_PAGE = /^\S+ \/api\/v1\/(library\/anime-entry|manga\/entry|onlinestream)\//

/** What the frame, the listeners and the mirrors ask at the start without showing it */
const LATER = new Set([
    "anilist/collection",
    "anilist/collection/raw",
    "aniyomi/state",
    "extensions/list",
    "extensions/list/manga-provider",
    "extensions/list/onlinestream-provider",
    "extensions/updates",
    "manga/anilist/collection/raw",
    "manga/collection",
    "manga/latest-chapter-numbers",
    "manga/preferences",
    "manga/source-refresh",
    "mobile-offline/snapshot",
    "playlists",
    "stremio/addons",
].map(path => `GET /api/v1/${path}`))

/** The wait ends after this long even without the library (it was never asked, or AniList is slow) */
export const LONGEST_START_WAIT_MS = 2500

export type StartOrder = {
    /** The wait of a request (`GET /api/v1/…`) for its turn, null when it may run now */
    turnOf: (what: string) => Promise<void> | null
    /** A request was answered or failed */
    ended: (what: string) => void
}

/** `inFront`: while the app is behind, its timers stand still, so nothing waits then */
export function createStartOrder(inFront: () => boolean): StartOrder {
    let open = () => {}
    let waiting: Promise<void> | null = null
    let over = false
    const end = () => {
        over = true
        open()
    }
    return {
        turnOf: what => {
            if (!over && (!inFront() || TITLE_PAGE.test(what))) end()
            if (over || !LATER.has(what)) return null
            return waiting ??= new Promise<void>(resolve => {
                const timer = setTimeout(end, LONGEST_START_WAIT_MS)
                open = () => {
                    clearTimeout(timer)
                    resolve()
                }
            })
        },
        ended: what => {
            if (!over && what === FIRST) end()
        },
    }
}
