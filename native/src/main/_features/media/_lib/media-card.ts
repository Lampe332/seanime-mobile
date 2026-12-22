import type { AL_BaseAnime, AL_BaseManga, Anime_EntryLibraryData, Anime_NakamaEntryLibraryData, Nullish } from "@/api/generated/types"
import type { Translate } from "@/lib/app-language"
import { anilist_getCurrentEpisodes } from "@/lib/helpers/media"
import { formatLabel, seasonYearLabel } from "./media-labels"

/*
 * What a media card shows, from media-entry-card.tsx / -components.tsx / anime-entry-card-unwatched-badge.tsx of the web
 * app (pure, so it is tested without React Native).
 */

type ListData = Nullish<{ progress?: number, status?: string, score?: number }>

/** The page a card opens, at the web app's paths: the anime page or the manga page. */
export function mediaEntryHref(type: "anime" | "manga", mediaId: number) {
    return type === "manga" ? `/manga/entry?id=${mediaId}` : `/entry?id=${mediaId}`
}

/** Episodes (anime) or chapters (manga) the progress counts against. */
export function cardProgressTotal(type: "anime" | "manga", media: Nullish<AL_BaseAnime | AL_BaseManga>) {
    return type === "anime" ? (media as AL_BaseAnime | undefined)?.episodes : (media as AL_BaseManga | undefined)?.chapters
}

/**
 * The thin progress line on top of the cover. The web condition reads `progress && anime ? episodes : chapters && not
 * completed` (operator precedence kept as shipped); the body then also needs progress and a total and hides it for
 * completed entries.
 */
export function cardProgressBar(type: "anime" | "manga", media: Nullish<AL_BaseAnime | AL_BaseManga>, listData: ListData) {
    const total = cardProgressTotal(type, media)
    const episodes = (media as AL_BaseAnime | undefined)?.episodes
    const chapters = (media as AL_BaseManga | undefined)?.chapters
    const show = (!!listData?.progress && type === "anime") ? !!episodes : (!!chapters && listData?.status !== "COMPLETED")
    if (!show || !listData?.progress || !total || listData.status === "COMPLETED") return null
    return { percent: Math.min(100, Math.ceil((listData.progress / total) * 100)), current: listData.status === "CURRENT" }
}

/**
 * The progress tab at the cover's foot: "6/12", manga always with a total ("7/-"); nothing without progress. A running
 * anime counts against the episodes out so far (`nextEpisode` − 1: "8/10"), else its episodes; without either only "8".
 */
export function cardProgressLabel(type: "anime" | "manga", progress: Nullish<number>, total: Nullish<number>, nextEpisode?: Nullish<number>) {
    if (!progress) return null
    if (type === "manga") return `${progress}/${total || "-"}`
    const aired = nextEpisode && nextEpisode > 1 ? nextEpisode - 1 : 0
    if (aired) return `${progress}/${aired}`
    return total ? `${progress}/${total}` : String(progress)
}

/** A character's width in em, bold and a little generous (S22: a capital of SUB DUB 0.575em); digits stand tabular */
const charEm = (char: string) => /\d/.test(char) ? 0.6 : /[.,:·'|]/.test(char) ? 0.3 : char === " " ? 0.28 : char === "/" ? 0.4 : /[-–]/.test(char) ? 0.5
    : /[MWmw]/.test(char) ? 0.9 : /[iljtfrI]/.test(char) ? 0.36 : /[A-ZÄÖÜ]/.test(char) ? 0.62 : char > "\u2E80" ? 1 : 0.58

/** Width in dp of a mark's bold text at `font` dp; Android's text size only ever widens it here */
export function markWidth(text: string, font: number, fontScale = 1) {
    return [...text].reduce((sum, char) => sum + charEm(char), 0) * font * Math.max(1, fontScale)
}

/** A mark's height: `base` dp, more where the system's text size needs it for its `line` dp line (2dp clear above and below) */
export function coverMarkHeight(base: number, line: number, fontScale = 1) {
    return Math.max(base, Math.ceil(line * fontScale + 4))
}

/**
 * The marks on a cover in dp, one size per card for all four corners (phone-cards.tsx draws with these, coverFit measures
 * with them). `pads` from roomy to tight; SUB/DUB: `audioPad` at the mark's ends, `audioIn` between the two words.
 */
type MarkSize = { pads: readonly number[], font: number, star: number, icon: number, gap: number, audioFont: number, audioPad: number, audioIn: number, border: number, between: number }
/** Classic: tabs out of the corners; `narrow` a card about three across, `compact` four across (compactCard) */
export const COVER_TAB = {
    wide: { pads: [8], font: 11, star: 11, icon: 12, gap: 4, audioFont: 10, audioPad: 7, audioIn: 4, border: 0, between: 2 },
    narrow: { pads: [6], font: 11, star: 11, icon: 12, gap: 4, audioFont: 10, audioPad: 5, audioIn: 3, border: 0, between: 2 },
    compact: { pads: [5], font: 10, star: 9, icon: 10, gap: 3, audioFont: 10, audioPad: 4, audioIn: 2, border: 0, between: 2 },
} as const satisfies Record<string, MarkSize>
/** Part "cards" New: chips inset from the cover's edges, a 1dp rim */
export const COVER_CHIP = {
    normal: { pads: [8, 5], font: 11, star: 11, icon: 12, gap: 4, audioFont: 10, audioPad: 7, audioIn: 4, border: 1, between: 4 },
    compact: { pads: [6, 4], font: 10, star: 9, icon: 10, gap: 4, audioFont: 10, audioPad: 5, audioIn: 4, border: 1, between: 4 },
} as const satisfies Record<string, MarkSize>

/** Below this width (dp) a card is about three across (S22 ~101dp, a row's card ~140dp): tighter tabs */
const NARROW_CARD = 150

export function coverMarkSize({ chips, compact, width }: { chips: boolean, compact: boolean, width: number }): MarkSize {
    if (chips) return compact ? COVER_CHIP.compact : COVER_CHIP.normal
    return compact ? COVER_TAB.compact : width > 0 && width < NARROW_CARD ? COVER_TAB.narrow : COVER_TAB.wide
}

export type CoverFitInput = {
    /** the card's width; 0 (unknown) shows everything */
    width: number
    /** New's chips instead of Classic's tabs, and their inset from the cover's edges */
    chips: boolean
    inset: number
    compact: boolean
    fontScale?: number
    library: boolean
    score: string | null
    season: string | null
    /** the card's own mark ("3 new", "5 left"), with its icon */
    badge: string | null
    badgeIcon: boolean
    /** it is news (new episodes, unread chapters) and goes before the progress; else (unwatched count) behind it */
    badgeFirst: boolean
    tag: string | null
    /** the tag is a count ("12/24", "Ep 9/12"), so it may keep only its own number ("12") */
    counted: boolean
    audio: boolean
    dub: boolean
}
/** "dub": DUB alone, where SUB DUB finds no room (every dubbed title has the subtitled version too) */
export type CoverAudio = "both" | "sub" | "dub"
export type CoverFit = {
    library: boolean
    score: string | null
    season: string | null
    badge: string | null
    tag: string | null
    audio: CoverAudio | null
    topPad: number
    bottomPad: number
}

type CoverRowMarks = Pick<CoverFit, "library" | "score" | "season" | "badge" | "tag" | "audio" | "topPad" | "bottomPad">

/** Width in dp of the cover's two rows with these marks, the space between left and right included. */
export function coverRowWidths(input: Pick<CoverFitInput, "chips" | "compact" | "width" | "fontScale" | "badgeIcon">, marks: CoverRowMarks) {
    const size = coverMarkSize(input)
    const text = (s: string, font = size.font) => markWidth(s, font, input.fontScale)
    const mark = (pad: number, inner: number) => inner > 0 ? 2 * size.border + 2 * pad + inner : 0
    const row = (...widths: number[]) => {
        const shown = widths.filter(w => w > 0)
        return shown.reduce((a, b) => a + b, 0) + Math.max(0, shown.length - 1) * size.between
    }
    const { library, score, season, badge, tag, audio, topPad, bottomPad } = marks
    const left = (library ? size.icon : 0) + (library && score ? size.gap : 0) + (score ? size.star + size.gap + text(score) : 0)
    const badgeInner = badge ? (input.badgeIcon ? size.icon + size.gap : 0) + text(badge) : 0
    const tagInner = tag ? text(tag) : 0
    // a tab holds badge and tag side by side around a hairline, New gives each its own chip
    const lower = input.chips ? [mark(bottomPad, badgeInner), mark(bottomPad, tagInner)]
        : [mark(bottomPad, badgeInner + (badge && tag ? 2 * size.gap + 1 : 0) + tagInner)]
    const audioInner = !audio ? 0 : audio === "both" ? text("SUB", size.audioFont) + text("DUB", size.audioFont) + 2 * size.audioIn + (input.chips ? 1 : 0) : text("SUB", size.audioFont)
    return { top: row(mark(topPad, left), season ? mark(topPad, text(season)) : 0), bottom: row(...lower, mark(size.audioPad, audioInner)) }
}

/**
 * What of its marks a cover shows (4.6.1, one rule for Classic and New): each row takes the first form that fits whole at
 * this width and text size, never a cut mark, never two that touch.
 *   above  library, score and season; the library mark goes first, then the score, the season last
 *   below  news (new episodes, unread chapters) before the progress before SUB/DUB before the unwatched count; the progress
 *          may keep its own number, SUB DUB may keep DUB. Two marks share the left corner only while SUB/DUB stays, and not
 *          on a compact card. A status word ("Releasing") takes nothing from anyone.
 */
export function coverFit(input: CoverFitInput): CoverFit {
    const { pads } = coverMarkSize(input)
    const room = input.width > 0 ? input.width - 2 * input.inset : Infinity
    const none: CoverRowMarks = { library: false, score: null, season: null, badge: null, tag: null, audio: null, topPad: pads[0]!, bottomPad: pads[0]! }

    const { library, score, season, badge, tag, counted, badgeFirst } = input
    const above = [
        { library, score, season }, { library: false, score, season }, { library, score: null, season }, { library: false, score: null, season },
        { library, score, season: null }, { library: false, score, season: null },
    ].flatMap(form => pads.map(topPad => ({ ...form, topPad })))
    const top = above.find(form => coverRowWidths(input, { ...none, ...form }).top <= room) ?? { library: false, score: null, season: null, topPad: none.topPad }

    const audios: (CoverAudio | null)[] = !input.audio ? [null] : input.dub ? ["both", "dub", null] : ["sub", null]
    const full = audios.slice(0, 1)
    type Form = { badge: string | null, tag: string | null, audios: (CoverAudio | null)[] }
    const pair: Form[] = badge && tag && !input.compact ? [{ badge, tag, audios: badgeFirst && counted && input.audio ? audios.slice(0, -1) : full }] : []
    const own: Form[] = badge ? [{ badge, tag: null, audios }] : []
    const count: Form[] = tag && counted ? [...new Set([tag, tag.split("/")[0]!])].map(tag => ({ badge: null, tag, audios })) : []
    const status: Form[] = tag && !counted ? [{ badge: null, tag, audios: full }] : []
    const below = [...pair, ...(badgeFirst ? [...own, ...count] : [...count, ...own]), ...status, { badge: null, tag: null, audios }]
        .flatMap(form => form.audios.flatMap(audio => pads.map(bottomPad => ({ badge: form.badge, tag: form.tag, audio, bottomPad }))))
    const bottom = below.find(form => coverRowWidths(input, { ...none, ...form }).bottom <= room) ?? { badge: null, tag: null, audio: null, bottomPad: none.bottomPad }
    return { ...top, ...bottom }
}

/** The own score in the line under the cover, dp at font scale 1: an 11dp star, 2dp, 12dp bold digits, 6dp clear of the text */
const SCORE_LINE = { font: 12, star: 11, gap: 2, clear: 6, regular: 0.92 } as const

/**
 * The line under a cover with the user's own score at its end ("Fall 2023   ★ 8.5"), `room` dp wide: without room for both
 * a season or list status gives up its year, then goes; a line that says when the next episode comes stays instead.
 */
export function ownScoreLine(meta: string, score: string | null, room: number, fontScale = 1): { meta: string, score: string | null } {
    if (!score) return { meta, score: null }
    const left = room - SCORE_LINE.star - SCORE_LINE.gap - SCORE_LINE.clear - markWidth(score, SCORE_LINE.font, fontScale)
    const fits = (text: string) => markWidth(text, SCORE_LINE.font, fontScale) * SCORE_LINE.regular <= left
    if (fits(meta)) return { meta, score }
    const front = /^(.*\S)\s+(?:19|20)\d{2}$/.exec(meta)?.[1]?.replace(/\s*·$/, "")
    if (front == null) return /^(?:19|20)\d{2}$/.test(meta) ? { meta: "", score } : { meta, score: null }
    return { meta: fits(front) ? front : "", score }
}

/** Unwatched episodes of a series being watched: from the local files when it is in the library, else from AniList. */
export function cardUnwatchedCount(media: Nullish<AL_BaseAnime>, progress: Nullish<number>,
    libraryData?: Nullish<Anime_EntryLibraryData>, nakamaLibraryData?: Nullish<Anime_NakamaEntryLibraryData>) {
    const unwatched = anilist_getCurrentEpisodes(media) - (progress ?? 0)
    const fromLibrary = nakamaLibraryData?.unwatchedCount ?? libraryData?.unwatchedCount ?? 0
    const inLibrary = !!nakamaLibraryData?.mainFileCount || !!libraryData?.mainFileCount
    const count = inLibrary ? fromLibrary : unwatched
    return count > 0 ? count : 0
}

/**
 * "Fall 2023" in the app language: the season and the year (seasonYear for anime, else the start year). With `withFormat`
 * (related titles) a format other than TV or manga leads: "Movie · 2021", "Novel · 2005".
 */
export function cardSeasonLine(t: Translate, media: Nullish<AL_BaseAnime | AL_BaseManga>, withFormat = false) {
    if (!media) return ""
    const season = seasonYearLabel(t, media as AL_BaseAnime)
    const format = withFormat && media.format && media.format !== "TV" && media.format !== "MANGA" ? formatLabel(t, media.format) : ""
    return [format, season].filter(Boolean).join(" · ")
}

/** The user's score badge colour (getScoreColor "user", as plain colours; Tailwind 4 has no bg-opacity). */
export function userScoreColor(score: number) {
    if (score < 40) return "rgba(220, 38, 38, 0.9)"
    if (score < 60) return "rgba(146, 64, 14, 0.9)"
    if (score < 70) return "rgba(101, 163, 13, 0.9)"
    if (score < 82) return "rgba(22, 163, 74, 0.9)"
    return "rgba(79, 70, 229, 0.8)"
}
