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
 * anime counts against the episodes out so far (`nextEpisode` − 1: "8/10", never fewer than were seen), else its
 * episodes; without either only "8".
 */
export function cardProgressLabel(type: "anime" | "manga", progress: Nullish<number>, total: Nullish<number>, nextEpisode?: Nullish<number>) {
    if (!progress) return null
    if (type === "manga") return `${progress}/${total || "-"}`
    const aired = nextEpisode && nextEpisode > 1 ? nextEpisode - 1 : 0
    if (aired) return `${progress}/${Math.max(aired, progress)}`
    return total ? `${progress}/${total}` : String(progress)
}

/** A character's width in em: Inter Bold's own advances (its font file), by kind and rounded up; digits, "-" and "+" stand tabular */
const charEm = (char: string) => /[\d+-]/.test(char) ? 0.65 : /[.,:·'|]/.test(char) ? 0.32 : /\s/.test(char) ? 0.27 : char === "/" ? 0.4 : char === "–" ? 0.51
    : char === "W" ? 1.04 : /[Mm]/.test(char) ? 0.93 : char === "w" ? 0.86 : /[iljI]/.test(char) ? 0.28 : /[tfr]/.test(char) ? 0.41
        : /[BEFJLPRSTZ]/.test(char) ? 0.67 : /[A-ZÄÖÜ]/.test(char) ? 0.77 : char > "\u2E80" ? 1 : /[А-Я]/.test(char) ? 0.8 : /[а-я]/.test(char) ? 0.66
            : /[bdgpqß]/.test(char) ? 0.64 : 0.62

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
 * with them). `pads` from roomy to tight, `dubPad` for DUB.
 */
type MarkSize = { pads: readonly number[], font: number, star: number, icon: number, gap: number, dubFont: number, dubPad: number, border: number, between: number }
/** Classic: tabs out of the corners; `narrow` a card about three across, `compact` four across (compactCard) */
export const COVER_TAB = {
    wide: { pads: [8], font: 11, star: 11, icon: 12, gap: 4, dubFont: 10, dubPad: 7, border: 0, between: 2 },
    narrow: { pads: [6], font: 11, star: 11, icon: 12, gap: 4, dubFont: 10, dubPad: 5, border: 0, between: 2 },
    compact: { pads: [5], font: 10, star: 9, icon: 10, gap: 3, dubFont: 10, dubPad: 4, border: 0, between: 2 },
} as const satisfies Record<string, MarkSize>
/** Part "cards" New: chips inset from the cover's edges, a 1dp rim */
export const COVER_CHIP = {
    normal: { pads: [8, 5], font: 11, star: 11, icon: 12, gap: 4, dubFont: 10, dubPad: 7, border: 1, between: 4 },
    compact: { pads: [6, 4], font: 10, star: 9, icon: 10, gap: 4, dubFont: 10, dubPad: 5, border: 1, between: 4 },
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
    /** a dub is known; subtitles alone get no mark, nearly every title has them */
    dub: boolean
}
export type CoverFit = {
    library: boolean
    score: string | null
    season: string | null
    badge: string | null
    tag: string | null
    dub: boolean
    topPad: number
    bottomPad: number
}

type CoverRowMarks = Pick<CoverFit, "library" | "score" | "season" | "badge" | "tag" | "dub" | "topPad" | "bottomPad">

/** Width in dp of the cover's two rows with these marks, the space between left and right included. */
export function coverRowWidths(input: Pick<CoverFitInput, "chips" | "compact" | "width" | "fontScale" | "badgeIcon">, marks: CoverRowMarks) {
    const size = coverMarkSize(input)
    const text = (s: string, font = size.font) => markWidth(s, font, input.fontScale)
    const mark = (pad: number, inner: number) => inner > 0 ? 2 * size.border + 2 * pad + inner : 0
    const row = (...widths: number[]) => {
        const shown = widths.filter(w => w > 0)
        return shown.reduce((a, b) => a + b, 0) + Math.max(0, shown.length - 1) * size.between
    }
    const { library, score, season, badge, tag, dub, topPad, bottomPad } = marks
    const left = (library ? size.icon : 0) + (library && score ? size.gap : 0) + (score ? size.star + size.gap + text(score) : 0)
    const badgeInner = badge ? (input.badgeIcon ? size.icon + size.gap : 0) + text(badge) : 0
    const tagInner = tag ? text(tag) : 0
    // a tab holds badge and tag side by side around a hairline, New gives each its own chip
    const lower = input.chips ? [mark(bottomPad, badgeInner), mark(bottomPad, tagInner)]
        : [mark(bottomPad, badgeInner + (badge && tag ? 2 * size.gap + 1 : 0) + tagInner)]
    return { top: row(mark(topPad, left), season ? mark(topPad, text(season)) : 0), bottom: row(...lower, mark(size.dubPad, dub ? text("DUB", size.dubFont) : 0)) }
}

/**
 * What of its marks a cover shows (4.6.1, one rule for Classic and New): each row takes the first form that fits whole at
 * this width and text size, never a cut mark, never two that touch.
 *   above  library, score and season; the library mark goes first, then the score, the season last
 *   below  news (new episodes, unread chapters) before the progress before the unwatched count, each before DUB; the progress
 *          may keep its own number. Two marks share the left corner only while DUB stays, and not on a compact card (whose
 *          progress stands under the title, compactCardLine). A status word ("Releasing") takes nothing from anyone.
 */
export function coverFit(input: CoverFitInput): CoverFit {
    const { pads } = coverMarkSize(input)
    const room = input.width > 0 ? input.width - 2 * input.inset : Infinity
    const none: CoverRowMarks = { library: false, score: null, season: null, badge: null, tag: null, dub: false, topPad: pads[0]!, bottomPad: pads[0]! }

    const { library, score, season, badge, tag, counted, badgeFirst } = input
    const above = [
        { library, score, season }, { library: false, score, season }, { library, score: null, season }, { library: false, score: null, season },
        { library, score, season: null }, { library: false, score, season: null },
    ].flatMap(form => pads.map(topPad => ({ ...form, topPad })))
    const top = above.find(form => coverRowWidths(input, { ...none, ...form }).top <= room) ?? { library: false, score: null, season: null, topPad: none.topPad }

    const full = [input.dub], dubs = input.dub ? [true, false] : full
    type Form = { badge: string | null, tag: string | null, dubs: boolean[] }
    const pair: Form[] = badge && tag && !input.compact ? [{ badge, tag, dubs: full }] : []
    const own: Form[] = badge ? [{ badge, tag: null, dubs }] : []
    const count: Form[] = tag && counted ? [...new Set([tag, tag.split("/")[0]!])].map(tag => ({ badge: null, tag, dubs })) : []
    const status: Form[] = tag && !counted ? [{ badge: null, tag, dubs: full }] : []
    const below = [...pair, ...(badgeFirst ? [...own, ...count] : [...count, ...own]), ...status, { badge: null, tag: null, dubs }]
        .flatMap(form => form.dubs.flatMap(dub => pads.map(bottomPad => ({ badge: form.badge, tag: form.tag, dub, bottomPad }))))
    const bottom = below.find(form => coverRowWidths(input, { ...none, ...form }).bottom <= room) ?? { badge: null, tag: null, dub: false, bottomPad: none.bottomPad }
    return { ...top, ...bottom }
}

/** What a card's tag is: a bare count ("5/24", "8") the progress, words with a number the episode, any other word a status */
export function coverTagKind(tag: string | undefined): "progress" | "episode" | "status" {
    return !tag || !/\d/.test(tag) ? "status" : /^\d+(\/\S*)?$/.test(tag) ? "progress" : "episode"
}

/** The own score in the line under the cover, dp at font scale 1: an 11dp star, 2dp, 12dp bold digits, 6dp clear of the text */
const SCORE_LINE = { font: 12, star: 11, gap: 2, clear: 6 } as const
/** The line's regular type: letters 4 % narrower than bold, digits as wide */
const lineWidth = (text: string, fontScale: number) =>
    markWidth(text, SCORE_LINE.font, fontScale) - 0.04 * markWidth(text.replace(/[\d/+-]/g, ""), SCORE_LINE.font, fontScale)
/** What the own score leaves the text before it */
const besideScore = (score: string, room: number, fontScale: number) => room - SCORE_LINE.star - SCORE_LINE.gap - SCORE_LINE.clear - markWidth(score, SCORE_LINE.font, fontScale)

/**
 * The line under a cover with the user's own score at its end ("Fall 2023   ★ 8.5"), `room` dp wide: without room for both
 * a season or list status gives up its year, then goes; a line that says when the next episode comes stays instead, too long
 * for the card with its time alone ("in 5 Tagen").
 */
export function ownScoreLine(text: string, score: string | null, room: number, fontScale = 1): { meta: string, score: string | null } {
    const meta = lineWidth(text, fontScale) > room && AIRING_LINE.test(text) ? AIRING_TIME.exec(text)?.[1] ?? text : text
    if (!score) return { meta, score: null }
    const left = besideScore(score, room, fontScale)
    const fits = (part: string) => lineWidth(part, fontScale) <= left
    if (fits(meta)) return { meta, score }
    const front = /^(.*\S)\s+(?:19|20)\d{2}$/.exec(meta)?.[1]?.replace(/\s*·$/, "")
    if (front == null) return /^(?:19|20)\d{2}$/.test(meta) ? { meta: "", score } : { meta, score: null }
    return { meta: fits(front) ? front : "", score }
}

/** "Ep 7 in 2 d" ("第7話は2日後"): an episode and its time, no count ("Ch. 5 / 120") and no year */
const AIRING_LINE = /\d[^\d/.,·]+\d/
/** its time alone ("in 2 d"), where the language puts the episode first */
const AIRING_TIME = /^[^\d\s]+ \d+ ([^\d\s]+ \d.*)$/

/**
 * The line under a compact card (compactCard), whose progress stands here and not on the cover: the progress ("5/24", a
 * manga's "Ch. 5 / 120"), else when the next episode comes, else season and year as before. The own score, or a series group's
 * average ("★ 8.7 · 3 parts"), follows where room is left. Every number is whole: a line too long for `room` takes a shorter form.
 */
export function compactCardLine(meta: string, progress: string | null, score: string | null, room: number, fontScale = 1): { meta: string, score: string | null } {
    const fits = (text: string) => lineWidth(text, fontScale) <= room
    const airing = AIRING_LINE.test(meta), time = AIRING_TIME.exec(meta)?.[1]
    const chapters = /(\d+) \/ (\d+)/.exec(meta)
    const counts = progress ? [progress, progress.split("/")[0]!] : chapters ? [meta, `${chapters[1]}/${chapters[2]}`, chapters[1]!] : []
    const shown = counts.find(fits) ?? counts.at(-1) ?? (airing ? [meta, ...(time ? [time] : [])].find(fits) ?? time : undefined)
    if (shown === undefined) return ownScoreLine(meta, score, room, fontScale)
    const own = score ?? (progress ? /^★ ([\d.,]+)/.exec(meta)?.[1] : undefined)
    return { meta: shown, score: own && lineWidth(shown, fontScale) <= besideScore(own, room, fontScale) ? own : null }
}

/** Whether the card's news leaves its progress no room on the cover, so that it stands in the line below (progressLine) */
export function progressOffCover(input: Pick<CoverFitInput, "width" | "chips" | "inset" | "fontScale" | "badgeFirst" | "dub"> & { badge: string | undefined, tag: string }): boolean {
    if (!input.badge || !input.badgeFirst) return false
    return coverFit({ ...input, badge: input.badge, compact: false, library: false, score: null, season: null, badgeIcon: false, counted: true }).tag === null
}

/** The line under a card whose progress moved there (progressOffCover): before the line's own words where both fit, else as on a compact card */
export function progressLine(meta: string, progress: string, score: string | null, room: number, fontScale = 1): { meta: string, score: string | null } {
    const left = score ? besideScore(score, room, fontScale) : room
    const both = [meta, AIRING_TIME.exec(meta)?.[1]].filter(part => !!part).map(part => `${progress} · ${part}`).find(text => lineWidth(text, fontScale) <= left)
    return both ? { meta: both, score } : compactCardLine(meta, progress, score, room, fontScale)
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
