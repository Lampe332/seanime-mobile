// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")
import { atomWithStorage } from "@/lib/storage"
import type { AL_BaseAnime, AL_BaseManga, AL_MediaListStatus } from "@/api/generated/types"
import { winterSeason } from "./winter-season"

/*
 * The gift on Home: a never started title of the user's own planned list. How the UI uses this file, in this order:
 *
 * 1. const seasonId = giftSeason(winterTestDay ?? today). Null: no package, read no list, /gift leads back to Home.
 *    The switch (winterSnowAtom) is the UI's to check.
 * 2. const view = giftView({ seasonId, state, anime, manga }) with `state` from winterGiftAtom and the raw collections'
 *    `MediaListCollection?.lists ?? []`; undefined only while a collection is not loaded.
 *    none/loading: draw nothing. popular: ask for popular titles, popularPool(...) then takes the place of view.pool,
 *    nextGift(pool, state, seasonId) is the gift (null: no package).
 * 3. The package stands there: setState(giftLanded(state, seasonId, gift)). It falls only while view.landed is false. Call it
 *    again when the gift is another one than the state's (a title left the list); without a change it returns the same object.
 * 4. The page: giftWaiting(gift.createdAt, today) for the tag and the sentence, giftHints(media) for the notes.
 *    gift.media is null for a popular title and for one taken off the lists: the UI loads it by gift.mediaId and gift.kind.
 * 5. Paper off: setState(giftOpened(state, seasonId, gift, Date.now())); from now on the view is "open".
 * 6. Exchange: next = nextGift(pool, state, seasonId), null hides the button; setState(giftExchanged(state, seasonId, next)).
 *    An empty view.pool: the popular titles again (null: the manga still load).
 * 7. Pass on: favoritePool(anime, seasonId) (empty: the manga with "MANGA", both empty: no button). Not stored, the own gift stays.
 * 8. Swiped away: setState(giftDismissed(state, seasonId)).
 */

/** The emergency brake: false hides the whole special */
export const GIFT_READY: boolean = true

export type GiftKind = "ANIME" | "MANGA"
export type GiftMedia = AL_BaseAnime | AL_BaseManga
type GiftDate = { year?: number }
/** A list of the anime or the manga collection, as far as the gift reads it */
export type GiftList = {
    status?: AL_MediaListStatus
    isCustomList?: boolean
    entries?: {
        id: number
        status?: AL_MediaListStatus
        progress?: number
        repeat?: number
        /** 0 to 100 in every score format, 0 is no score (core/anilist/queries.ts) */
        score?: number
        private?: boolean
        /** Seconds; 0 or missing is unknown */
        createdAt?: number
        startedAt?: GiftDate
        completedAt?: GiftDate
        media?: GiftMedia
    }[]
}
type GiftEntry = NonNullable<GiftList["entries"]>[number]

export type Gift = {
    mediaId: number
    kind: GiftKind
    /** A popular title from outside the lists */
    popular: boolean
    media: GiftMedia | null
    createdAt: number | null
}

export type GiftState = {
    season: string
    /** The package has fallen into the snow */
    landed: boolean
    dismissed: boolean
    mediaId: number | null
    kind: GiftKind
    popular: boolean
    /** Milliseconds; null while it is wrapped */
    openedAt: number | null
    /** The titles given back in this round of exchanging */
    shown: number[]
}

export const winterGiftAtom = atomWithStorage<GiftState | null>("sea-ui-settings-winter-gift", null)

/** The winter whose gift is there today (December 24 to January 6), or null */
export function giftSeason(today: string, ready = GIFT_READY): string | null {
    const winter = ready ? winterSeason(today) : null
    return winter && winter.day >= 4 ? winter.id : null
}

/* ---- What may be in it ---- */

const SEQUEL = [
    /\bseason\s*(?:0*[2-9]|[1-9]\d+)\b/i,
    /\b(?:part|cour)\s*(?:0*[2-9]|[1-9]\d+)\b/i,
    /\b(?:season|part|cour)\s+(?:two|three|four|five|six|ii|iii|iv|v|vi)\b/i,
    /\b(?:2nd|3rd|[4-9]th|[1-9]\d+(?:st|nd|rd|th)|second|third|fourth|fifth|sixth|final)\s+(?:season|part|cour)\b/i,
    /\bfinal chapters?\b/i,
    /\bS[2-9]\b/,
    /\b(?:II|III|IV|VI|VII|VIII|IX)\b/,
    / V$/,
    // "Hoshi! 2", but not "Kaiju No. 8"
    /(?<!\bno\.?) [2-9]$/i,
    /(?:[2-9]|[1-9]\d+|[二三四五六七八九十])\s*(?:期|季|기)/,
    /第\s*(?:[2-9]|[1-9]\d+|[二三四五六七八九十])\s*(?:シーズン|クール|部)/,
    /(?:シーズン|시즌)\s*(?:[2-9]|[1-9]\d+)/,
    /(?:セカンド|サード|ファイナル)\s*シーズン/,
]

/** Whether one of the titles says that it continues another one. NFKC turns "Ⅱ" into "II" and "２" into "2". */
export function isSequelTitle(title: GiftMedia["title"]): boolean {
    const names = new Set([title?.english, title?.romaji, title?.native, title?.userPreferred])
    return [...names].some(name => {
        if (!name) return false
        const plain = name.normalize("NFKC").trim()
        return SEQUEL.some(pattern => pattern.test(plain))
    })
}

/** Fit for a phone that is handed around: a cover, nothing for adults */
function presentable(media: GiftMedia): boolean {
    const cover = media.coverImage?.extraLarge || media.coverImage?.large || media.coverImage?.medium
    // AniList's stand-in for a missing cover is ".../default.jpg"
    return !!cover && !/\/default\.\w+$/.test(cover) && !media.isAdult && !media.genres?.some(genre => /^(ecchi|hentai)$/i.test(genre))
}

const isOut = (media: GiftMedia) => media.status === "FINISHED" || media.status === "RELEASING"

type Row = { entry: GiftEntry, media: GiftMedia, status?: AL_MediaListStatus, private: boolean }

/** Every title of the lists once (custom lists repeat them); private in one list is private. */
function rowsOf(lists: readonly GiftList[]): Map<number, Row> {
    const rows = new Map<number, Row>()
    for (const list of lists) for (const entry of list.entries ?? []) {
        if (!entry.media) continue
        const known = rows.get(entry.media.id)
        if (known) known.private ||= !!entry.private
        else rows.set(entry.media.id, { entry, media: entry.media, status: entry.status ?? list.status, private: !!entry.private })
    }
    return rows
}

const giftOf = ({ entry, media }: Row, kind: GiftKind): Gift =>
    ({ mediaId: media.id, kind, popular: false, media, createdAt: entry.createdAt || null })

/** Planned and never started. A date or a repeat says that it was seen before and planned again. */
function neverStarted({ entry, status }: Row): boolean {
    return status === "PLANNING" && !entry.progress && !entry.repeat && !entry.startedAt?.year && !entry.completedAt?.year
}

/* ---- The draw ---- */

/** The lot of a title in a winter, 0 < r < 1: always the same, whatever else is on the list (mulberry32's mix) */
function lot(seasonId: string, mediaId: number): number {
    let n = Math.imul(Number(seasonId), 0x9e3779b1) ^ Math.imul(mediaId, 0x85ebca6b)
    n = Math.imul(n ^ n >>> 15, n | 1)
    n ^= n + Math.imul(n ^ n >>> 7, n | 61)
    return (((n ^ n >>> 14) >>> 0) + 0.5) / 4294967296
}

const YEAR_SECONDS = 31_557_600

/** A title's place in the draw, the lowest comes first. Every year of waiting (up to ten) adds one more chance. */
function place(seasonId: string, gift: Gift): number {
    const waited = gift.createdAt ? (Date.UTC(Number(seasonId), 11, 24) / 1000 - gift.createdAt) / YEAR_SECONDS : 0
    return -Math.log(lot(seasonId, gift.mediaId)) / (1 + Math.min(10, Math.max(0, waited)))
}

function drawn(gifts: Gift[], seasonId: string): Gift[] {
    return gifts
        .map(gift => ({ gift, at: place(seasonId, gift) }))
        .sort((a, b) => a.at - b.at || a.gift.mediaId - b.gift.mediaId)
        .map(({ gift }) => gift)
}

function poolOf(rows: Map<number, Row>, seasonId: string, kind: GiftKind): Gift[] {
    const fits = [...rows.values()].filter(row => !row.private && neverStarted(row) && isOut(row.media) && presentable(row.media) && !isSequelTitle(row.media.title))
    return drawn(fits.map(row => giftOf(row, kind)), seasonId)
}

/** What the package may hold, in the order of this winter */
export function giftPool(lists: readonly GiftList[], seasonId: string, kind: GiftKind = "ANIME"): Gift[] {
    return poolOf(rowsOf(lists), seasonId, kind)
}

/** Popular anime that are on neither list, in the order they came: for users without a fitting planned title */
export function popularPool(titles: readonly GiftMedia[], anime: readonly GiftList[], manga: readonly GiftList[]): Gift[] {
    const listed = [rowsOf(anime), rowsOf(manga)]
    return titles
        .filter(media => !listed.some(rows => rows.has(media.id)) && isOut(media) && presentable(media) && !isSequelTitle(media.title))
        .map(media => ({ mediaId: media.id, kind: "ANIME", popular: true, media, createdAt: null }))
}

/** The user's favorites to pass on: in the top quarter of the own scores and at least 8 of 10 */
export function favoritePool(lists: readonly GiftList[], seasonId: string, kind: GiftKind = "ANIME"): Gift[] {
    const rated = [...rowsOf(lists).values()].filter(row => (row.entry.score ?? 0) > 0)
    const scores = rated.map(row => row.entry.score!).sort((a, b) => b - a)
    const least = Math.max(80, scores[Math.ceil(scores.length / 4) - 1] ?? 0)
    return drawn(rated.filter(row => row.entry.score! >= least && !row.private && presentable(row.media)).map(row => giftOf(row, kind)), seasonId)
}

/* ---- What is shown ---- */

/** The stored state, if it belongs to this winter; another winter (or a broken value) is empty. */
function current(state: GiftState | null, seasonId: string): GiftState | null {
    return state?.season === seasonId && Array.isArray(state.shown) ? state : null
}

export type GiftView =
    /** Swiped away, or the opened title was marked private since */
    | { phase: "none" }
    | { phase: "loading" }
    /** Nothing fits on either list: the UI asks for popular titles (popularPool) */
    | { phase: "popular" }
    /** `pool`: what the exchange chooses from; empty: popular titles */
    | { phase: "wrapped", gift: Gift, pool: Gift[], landed: boolean }
    /** `pool` is null while the manga it would come from are not loaded */
    | { phase: "open", gift: Gift, pool: Gift[] | null }

/** What the snow and the page show now. A list is undefined while it is not loaded. */
export function giftView({ seasonId, state: stored, anime, manga }: {
    seasonId: string
    state: GiftState | null
    anime: readonly GiftList[] | undefined
    manga: readonly GiftList[] | undefined
}): GiftView {
    const state = current(stored, seasonId)
    if (state?.dismissed) return { phase: "none" }
    if (!anime) return { phase: "loading" }

    const animeRows = rowsOf(anime)
    const animePool = poolOf(animeRows, seasonId, "ANIME")
    // the manga count when no anime fits, and for a manga that was chosen before
    if (!manga && (!animePool.length && state?.openedAt == null || state?.mediaId != null && state.kind === "MANGA")) return { phase: "loading" }
    const mangaRows = rowsOf(manga ?? [])
    const mangaPool = poolOf(mangaRows, seasonId, "MANGA")
    const pool = animePool.length ? animePool : mangaPool

    if (state?.mediaId != null) {
        const { mediaId, kind, popular } = state
        const row = (kind === "MANGA" ? mangaRows : animeRows).get(mediaId)
        const unlisted: Gift = { mediaId, kind, popular, media: null, createdAt: null }
        if (state.openedAt != null) {
            if (row && (row.private || !presentable(row.media))) return { phase: "none" }
            return { phase: "open", gift: row ? giftOf(row, kind) : unlisted, pool: animePool.length || manga ? pool : null }
        }
        const kept = row ? (kind === "MANGA" ? mangaPool : animePool).find(gift => gift.mediaId === mediaId) : popular ? unlisted : undefined
        if (kept) return { phase: "wrapped", gift: kept, pool, landed: state.landed }
    }

    const gift = nextGift(pool, state, seasonId)
    return gift ? { phase: "wrapped", gift, pool, landed: !!state?.landed } : { phase: "popular" }
}

/** The title that comes after the state's: one that was not there yet, or a new round once all were. Null: there is no other. */
export function nextGift(pool: readonly Gift[] | null, stored: GiftState | null, seasonId: string): Gift | null {
    const state = current(stored, seasonId)
    const others = (pool ?? []).filter(gift => gift.mediaId !== state?.mediaId)
    return others.find(gift => !state?.shown.includes(gift.mediaId)) ?? others[0] ?? null
}

export function canExchange(pool: readonly Gift[] | null, state: GiftState | null, seasonId: string): boolean {
    return nextGift(pool, state, seasonId) !== null
}

/* ---- The steps; each returns the state to store ---- */

function holding(state: GiftState | null, seasonId: string, gift: Gift): GiftState {
    return {
        season: seasonId, landed: true, dismissed: state?.dismissed ?? false, mediaId: gift.mediaId, kind: gift.kind, popular: gift.popular,
        openedAt: null, shown: state?.shown ?? [],
    }
}

/** The package with this gift stands in the snow. */
export function giftLanded(stored: GiftState | null, seasonId: string, gift: Gift): GiftState {
    const state = current(stored, seasonId)
    return state?.landed && state.mediaId === gift.mediaId && state.kind === gift.kind ? state : holding(state, seasonId, gift)
}

/** The paper is off. */
export function giftOpened(stored: GiftState | null, seasonId: string, gift: Gift, now: number): GiftState {
    const landed = giftLanded(stored, seasonId, gift)
    return landed.openedAt != null ? landed : { ...landed, openedAt: now }
}

/** The title goes back and `next` (nextGift) stands there wrapped. */
export function giftExchanged(stored: GiftState | null, seasonId: string, next: Gift): GiftState {
    const state = current(stored, seasonId)
    const back = state?.mediaId != null ? [...state.shown.filter(id => id !== state.mediaId), state.mediaId] : state?.shown ?? []
    // a title that was there before: all had their turn, a new round begins
    return { ...holding(state, seasonId, next), shown: back.includes(next.mediaId) ? [] : back }
}

/** Swiped away until next winter */
export function giftDismissed(stored: GiftState | null, seasonId: string): GiftState {
    const state = current(stored, seasonId)
    return state ? { ...state, dismissed: true }
        : { season: seasonId, landed: false, dismissed: true, mediaId: null, kind: "ANIME", popular: false, openedAt: null, shown: [] }
}

/* ---- What the page says ---- */

export type GiftHint = { type: "genre", genre: string } | { type: "year", year: number } | { type: "episodes", count: number }

/** The notes that fall out while shaking, in this order; what is unknown is left out. */
export function giftHints(media: GiftMedia | null): GiftHint[] {
    if (!media) return []
    const hints: GiftHint[] = []
    const genre = media.genres?.[0]
    const year = "seasonYear" in media && media.seasonYear || media.startDate?.year
    const count = "episodes" in media && media.episodes
    if (genre) hints.push({ type: "genre", genre })
    if (year) hints.push({ type: "year", year })
    if (count) hints.push({ type: "episodes", count })
    return hints
}

/** Since when (ms, for the tag) and for how many days (for the sentence, from 30 on) a title waits; null: say nothing. */
export function giftWaiting(createdAt: number | null | undefined, today: string): { since: number | null, days: number | null } {
    if (!createdAt) return { since: null, days: null }
    const since = createdAt * 1000
    const date = new Date(since)
    // calendar days, so the change to summer time does not count
    const days = Math.round((Date.parse(today) - Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())) / 86_400_000)
    if (days < 0) return { since: null, days: null }
    return { since, days: days >= 30 ? days : null }
}
