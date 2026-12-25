// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")
import { plural, type Translate } from "@/lib/language/app-language"
import { formatDate, formatNumber } from "@/lib/i18n/format"
import { isCustomSource } from "@/lib/server/utils"
import { giftWidth } from "@/lib/winter/gift-shapes"
import { giftHints, giftWaiting, type GiftKind, type GiftMedia } from "@/lib/winter/winter-gift"
import { genreLabel } from "@/features/discover/logic/discover-phone"

/* What stands on the page of the gift and where, without React. */

export type GiftButton = "unwrap" | "open" | "exchange" | "pass" | "share" | "back"

export type GiftPageState = {
    title: string
    kind: GiftKind
    media: GiftMedia
    popular: boolean
    /** Seconds */
    createdAt: number | null
    today: string
    opened: boolean
    bowOpen: boolean
    /** A favorite for somebody else, not the own gift */
    passing: boolean
    reduced: boolean
    canExchange: boolean
    canPass: boolean
    canShare: boolean
}

/** A text on the two lines of the tag, broken at the word nearest above the middle; without spaces all on the large line */
function twoLines(text: string) {
    const words = text.split(" "), cut = Math.floor(words.length / 2)
    return { label: words.slice(0, cut).join(" "), value: words.slice(cut).join(" ") }
}

export function giftPageText(t: Translate, language: string, s: GiftPageState) {
    const { since, days } = giftWaiting(s.createdAt, s.today)
    const wrapped = !s.opened

    let line: string | null
    if (!wrapped) {
        const shown = formatNumber(days ?? 0, language)
        line = s.passing || days === null ? null : plural(t, days,
            ["On your list for 1 day and never started.", "On your list for {0} days and never started."],
            ["Seit 1 Tag auf deiner Liste und nie angefangen.", "Seit {0} Tagen auf deiner Liste und nie angefangen."], shown)
    }
    else if (s.bowOpen && !s.reduced) line = t("Pull off the paper.", "Zieh das Papier ab.")
    else if (s.passing) line = t("One of your favorites. Hand your phone to someone next to you.", "Einer deiner Lieblinge. Gib das Handy jemandem neben dir.")
    else line = s.reduced ? null : t("Shake your phone or pull the bow.", "Schüttle dein Handy oder zieh an der Schleife.")

    // the date belongs to the own list, so a favorite that is passed on has no tag
    const tag = !wrapped || s.passing ? null
        : s.popular ? twoLines(t("Not on your list yet", "Noch nicht auf deiner Liste"))
            : since === null ? null
                : { label: t("On your list since", "Auf deiner Liste seit"), value: formatDate(new Date(since), language, "monthYear") }

    const buttons: GiftButton[] = wrapped ? ["unwrap"]
        : s.passing ? s.canShare ? ["share", "back"] : ["back"]
            : ["open", ...s.canExchange ? ["exchange" as const] : [], ...s.canPass ? ["pass" as const] : []]

    return {
        heading: wrapped ? t("What could it be?", "Was ist wohl drin?") : s.title,
        line,
        tag,
        tagSpoken: tag && `${tag.label} ${tag.value}`.trim(),
        hints: giftHints(s.media).map(hint => hint.type === "genre" ? genreLabel(t, hint.genre)
            : hint.type === "year" ? String(hint.year)
                : plural(t, hint.count, ["1 episode", "{0} episodes"], ["1 Folge", "{0} Folgen"], formatNumber(hint.count, language))),
        buttons,
        labels: {
            unwrap: t("Unwrap", "Auspacken"),
            open: s.kind === "MANGA" ? t("Open manga", "Manga öffnen") : t("Open anime", "Anime öffnen"),
            exchange: t("Exchange", "Umtauschen"),
            pass: t("Pass one on", "Weiterreichen"),
            share: t("Share", "Teilen"),
            back: t("Back to your gift", "Zurück zu deinem Geschenk"),
        } satisfies Record<GiftButton, string>,
    }
}

/** The page of a title on AniList; null for one that AniList does not have */
export function giftLink(kind: GiftKind, mediaId: number): string | null {
    return isCustomSource(mediaId) ? null : `https://anilist.co/${kind === "MANGA" ? "manga" : "anime"}/${mediaId}`
}

/* ---- Where it stands ---- */

const BUTTON_HEIGHT = 52
export const BUTTON_GAP = 10
const CLOSE_ROW = 56
const buttonsHeight = (rows: number) => rows * BUTTON_HEIGHT + (rows - 1) * BUTTON_GAP

/**
 * In dp, for a page of `width` x `height`. `top` is where the head starts (under the close button), `bottom` the room for the bar
 * and the mini player, `header` the height of heading and line. The parcel keeps its size from wrapped to open; open it moves
 * up by `rise` into the room of the head, for the title stands below it. Shares of the width: gift-shapes.ts GIFT_PICTURES at 250.
 */
/** About how tall title and line stand once it is open; known before the paper is off, so the parcel does not change its size */
export function openTextHeight(title: string, line: string | null, width: number, fontScale: number) {
    const lines = (text: string, letter: number) => Math.max(1, Math.ceil(text.length * letter * fontScale / width))
    return (Math.min(3, lines(title, 12.4)) * 30 + (line ? 6 + lines(line, 7.4) * 22 : 0)) * fontScale
}

export function giftPageLayout({ width, height, top, bottom, header, fontScale, openText = 62 * fontScale }: {
    width: number, height: number, top: number, bottom: number, header: number, fontScale: number, openText?: number
}) {
    // Android's 1.3 arrives as 1.29999995; beside the parcel the buttons have half the width
    const wide = width > height * 1.1, stacked = fontScale > (wide ? 1.1 : 1.29)
    const most = giftWidth(width, height)
    // snow on the cover, slips of paper above the parcel, ribbon and scraps in the snow below it
    const CAP = .14, SLIPS = .18, SNOW = .31
    const fit = (room: number, share: number) => Math.floor(Math.max(stacked ? 160 : 120, Math.min(most, room / share)))

    if (wide) {
        const upper = top - CLOSE_ROW + 8
        const parcel = fit(height - upper - bottom - 12, 1.5 + CAP)
        const parcelTop = Math.round(Math.max(upper + parcel * CAP, (height - bottom - parcel * 1.5) / 2))
        return { wide, stacked, parcel, parcelTop, rise: 0, text: 0, lift: 0, centre: Math.round(width * .3), textLeft: Math.round(width * .53) }
    }

    const said = openText + 16, open = buttonsHeight(stacked ? 3 : 2)
    const parcel = Math.min(
        fit(height - top - header - 14 - 24 - BUTTON_HEIGHT - bottom, 1.5 + SLIPS),
        fit(height - top - 6 - said - open - bottom, 1.5 + CAP + SNOW),
    )
    const text = Math.round(parcel * SNOW + said)
    const start = top + header + 14 + parcel * SLIPS
    const over = start + parcel * 1.5 + text + open + bottom - height
    const rise = Math.round(Math.max(0, Math.min(over, start - top - 6 - parcel * CAP)))
    // a tall tablet: everything comes towards the middle together
    const spare = Math.max(0, height - bottom - Math.max(start + parcel * 1.5 + 24 + BUTTON_HEIGHT, start - rise + parcel * 1.5 + text + open))
    const lift = Math.min(width, height) >= 600 ? Math.round(spare * .4) : 0
    return { wide, stacked, parcel, parcelTop: Math.round(start) + lift, rise, text, lift, centre: Math.round(width / 2), textLeft: 0 }
}
