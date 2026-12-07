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

/** The pill's measures (media-entry-card.tsx CardPill), dp at font scale 1: 11dp tabular digits, a 14dp icon, a hairline. */
export const CARD_PILL = { inset: 6, font: 11, charEm: 0.6, icon: 14, iconGap: 4, divider: 1 } as const
export type CardPillFit = { top: boolean, label: string | null, pad: number, gap: number }

/**
 * The lower tabs of a compact card (phone-cards.tsx CoverBadges, compactCard), dp at font scale 1: the progress tab 10dp
 * digits, a 10dp icon, 5dp padding (pl/pr-[5px]), 4dp gaps (gap-1); SUB and DUB each 9dp bold caps with 6dp padding
 * (pl-[4px] pr-[2px], pl-[2px] pr-[4px]). The left tab keeps 2dp clear (marginRight). SUB DUB measured 43dp on an S22
 * (P18); 0.65em per cap keeps a few dp in hand, so the left tab never comes out short and cut.
 */
export const CARD_PILL_COMPACT = { font: 10, icon: 10, pad: 5, gap: 4, margin: 2, audioFont: 9, audioEm: 0.65, audioPad: 6 } as const

/** Width of a compact card's SUB tab, with `dub` SUB and DUB, at `fontScale` */
export function cardAudioTabWidth(dub: boolean, fontScale = 1) {
    const one = CARD_PILL_COMPACT.audioPad + 3 * CARD_PILL_COMPACT.audioFont * CARD_PILL_COMPACT.audioEm * Math.max(1, fontScale)
    return Math.ceil((dub ? 2 : 1) * one)
}

/** Width of a pill (`top` the unwatched / unread count beside its icon, `label` the progress) at `fontScale`. */
export function cardPillWidth(top: string | null, label: string | null, fontScale = 1, pad = 7, gap = 6, compact = false) {
    const font = compact ? CARD_PILL_COMPACT.font : CARD_PILL.font
    const char = font * CARD_PILL.charEm * Math.max(1, fontScale)
    const topWidth = top ? (compact ? CARD_PILL_COMPACT.icon : CARD_PILL.icon) + CARD_PILL.iconGap + top.length * char : 0
    const labelWidth = label ? label.length * char : 0
    return 2 * pad + topWidth + (top && label ? 2 * gap + CARD_PILL.divider : 0) + labelWidth
}

/** The score badge bottom right (media-entry-card.tsx), dp at font scale 1: 56dp at least, a 13dp star, 14dp bold digits. */
export const CARD_SCORE = { minWidth: 56, pad: 6, star: 13, gap: 4, font: 14, charEm: 0.6, space: 4 } as const

/** Width of the score badge for `score` (AniList 0-100, shown as "9", "9.5", "10") at `fontScale`. */
export function cardScoreWidth(score: number, fontScale = 1) {
    const text = String(score / 10)
    const char = CARD_SCORE.font * CARD_SCORE.charEm * Math.max(1, fontScale)
    return Math.max(CARD_SCORE.minWidth, Math.ceil(2 * CARD_SCORE.pad + CARD_SCORE.star + CARD_SCORE.gap + text.length * char))
}

/**
 * What of the pill a card `cardWidth` wide shows, on one line and inside the card: all of it; all of it with tighter
 * spacing; the progress alone ("31/170", the count goes); the episodes done alone ("31"). Never a cut digit. With a score
 * badge `badgeWidth` wide in the right corner the pill keeps a visible gap to it and shows nothing rather than run under it.
 * A `compact` card (compactCard) measures its own smaller tab, flush in the corner beside the audio tab (cardAudioTabWidth).
 */
export function cardPillFit(cardWidth: number, top: string | null, label: string | null, fontScale = 1, badgeWidth = 0, compact = false): CardPillFit {
    const room = compact
        ? cardWidth - (badgeWidth > 0 ? badgeWidth + CARD_PILL_COMPACT.margin : 0)
        : cardWidth - CARD_PILL.inset - (badgeWidth > 0 ? badgeWidth + CARD_SCORE.space : CARD_PILL.inset)
    const done = label?.split("/")[0] ?? null
    const { pad, gap } = CARD_PILL_COMPACT
    const tries: CardPillFit[] = compact ? [
        { top: !!top, label, pad, gap },
        ...(label ? [{ top: false, label, pad, gap }, { top: false, label: done, pad, gap }] : []),
    ] : [
        { top: !!top, label, pad: 7, gap: 6 },
        { top: !!top, label, pad: 5, gap: 4 },
        ...(label ? [{ top: false, label, pad: 7, gap: 6 }, { top: false, label, pad: 5, gap: 4 }, { top: false, label: done, pad: 5, gap: 4 }] : []),
    ]
    const fit = tries.find(fit => cardPillWidth(fit.top ? top : null, fit.label, fontScale, fit.pad, fit.gap, compact) <= room)
    if (fit) return fit
    return badgeWidth > 0 && !compact ? { top: false, label: null, pad: 5, gap: 4 } : tries[tries.length - 1]!
}

/** Part "cards" New: the chips' sizes (phone-cards.tsx CoverChips); bold digits and capitals measured a little wide */
export const COVER_CHIP = {
    normal: { pad: 8, tight: 5, font: 11, star: 11, icon: 12, audioPad: 7, audioFont: 10 },
    compact: { pad: 6, tight: 4, font: 10, star: 9, icon: 10, audioPad: 5, audioFont: 9 },
    border: 1, gap: 4, charEm: 0.64, capsEm: 0.74,
} as const

export type CoverChipsInput = {
    width: number
    inset: number
    compact: boolean
    fontScale?: number
    library: boolean
    score: string | null
    season: string | null
    badge: string | null
    tag: string | null
    /** the tag is a count ("12/24"), so it may keep only its own number ("12") */
    counted: boolean
    audio: boolean
    dub: boolean
}
export type CoverChipsFit = {
    library: boolean
    score: string | null
    season: string | null
    badge: string | null
    tag: string | null
    topPad: number
    bottomPad: number
    /** SUB/DUB stays (false when it gave way to the count) */
    audio: boolean
}

/**
 * Stresstest 3: the New chips of a card three across ran out of room and ended in "…" ("Relea…", a bare "…"). Each row
 * takes the longest form that fits whole: tighter padding first, then the lower row lets the unread count go, then the
 * count keeps only its own number ("12/24" → "12"); a mark that still does not fit stays off the cover, never cut.
 */
export function coverChipsFit(input: CoverChipsInput): CoverChipsFit {
    const size = input.compact ? COVER_CHIP.compact : COVER_CHIP.normal
    const scale = Math.max(1, input.fontScale ?? 1)
    const { border, gap } = COVER_CHIP
    const text = (s: string, font: number, em: number) => s.length * font * em * scale
    const chip = (pad: number, inner: number) => 2 * border + 2 * pad + inner
    const room = input.width - 2 * input.inset

    const topLeft = (pad: number, library: boolean, score: string | null) => !library && !score ? 0
        : chip(pad, (library ? size.icon : 0) + (library && score ? gap : 0) + (score ? size.star + gap + text(score, size.font, COVER_CHIP.charEm) : 0))
    const topRight = (pad: number, season: string | null) => season ? chip(pad, text(season, size.font, COVER_CHIP.capsEm)) : 0
    const row = (...widths: number[]) => {
        const shown = widths.filter(w => w > 0)
        return shown.reduce((a, b) => a + b, 0) + Math.max(0, shown.length - 1) * gap
    }
    type Top = { library: boolean, score: string | null, season: string | null, pad: number }
    const { library, score, season } = input
    const topTries: Top[] = [
        { library, score, season, pad: size.pad },
        { library, score, season, pad: size.tight },
        { library: false, score, season, pad: size.tight },
        { library, score, season: null, pad: size.tight },
        { library: false, score, season: null, pad: size.tight },
        { library: false, score: null, season, pad: size.tight },
    ]
    const top = topTries.find(o => row(topLeft(o.pad, o.library, o.score), topRight(o.pad, o.season)) <= room)
        ?? { library: false, score: null, season: null, pad: size.tight }

    const audioText = text("SUB", size.audioFont, COVER_CHIP.capsEm)
    const audio = input.audio ? chip(size.audioPad, audioText + (input.dub ? 2 * gap + 1 + audioText : 0)) : 0
    const lower = room - (audio > 0 ? audio + gap : 0)
    const badgeChip = (pad: number, badge: string | null) => badge ? chip(pad, size.icon + gap + text(badge, size.font, COVER_CHIP.charEm)) : 0
    const tagChip = (pad: number, tag: string | null) => tag ? chip(pad, text(tag, size.font, COVER_CHIP.charEm)) : 0
    type Bottom = { badge: string | null, tag: string | null, pad: number }
    const { badge, tag } = input
    const done = input.counted && tag ? tag.split("/")[0]! : null
    const bottomTries: Bottom[] = [
        { badge, tag, pad: size.pad },
        { badge, tag, pad: size.tight },
        { badge: null, tag, pad: size.tight },
        ...(done && done !== tag ? [{ badge: null, tag: done, pad: size.tight }] : []),
        { badge, tag: null, pad: size.tight },
    ]
    const fits = (o: Bottom, space: number) => (!!o.badge || !!o.tag) && row(badgeChip(o.pad, o.badge), tagChip(o.pad, o.tag)) <= space
    const beside = bottomTries.find(o => fits(o, lower))
    // the card's own count (progress, unread) matters more than SUB/DUB: without room beside it, the audio chip gives way;
    // a status word ("Releasing") does not
    const alone = !beside && audio > 0 && (input.counted || !!badge) ? bottomTries.find(o => (!!o.badge || input.counted) && fits(o, room)) : undefined
    const bottom = beside ?? alone ?? { badge: null, tag: null, pad: size.tight }

    return { library: top.library, score: top.score, season: top.season, badge: bottom.badge, tag: bottom.tag, topPad: top.pad, bottomPad: bottom.pad,
        audio: input.audio && !alone }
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
