import type { AnilistAnime, AnilistManga } from "@/api/types"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { usePart } from "@/lib/theme/use-ui-settings"
import { cardLook, chipInk, TAB_GROUND, tabInk, type CardLook } from "@/components/shared/card-look"
import { coverFit, coverMarkHeight, coverMarkSize, coverTagKind, type CoverFit } from "@/features/media/logic/media-card"
import { useAtomValue } from "jotai"
import { useServerStatus } from "@/state/use-server-status"
import Library from "lucide-react-native/icons/library"
import Star from "lucide-react-native/icons/star"
import { coverCorners, coverScore, useEnglishDub, type BadgeMedia } from "@/features/media/logic/cover-badges"
import { useCoverBadge } from "@/features/media/logic/cover-season"
import { onlinestreamSubDubCountsAtom } from "@/features/onlinestream/logic/onlinestream.atoms"
import React from "react"
import { useWindowDimensions, View } from "react-native"
import { TABULAR } from "@/components/shared/cover-text"

export type Media = AnilistAnime | AnilistManga

/**
 * A tap opens the anime page (`/entry?id=`) or the manga page (`/manga/entry?id=`), a long press the card menu with
 * Preview, the caller's items and, for anime of the library, "Add to playlist" (2.14), as Home's cards.
 */
/** The one switch point of the cards' look, Classic or New (card-look.ts) */
export const useCardLook = (): CardLook => cardLook(usePart("cards"))

/** The cover's corner radius (rounded-surface-sm): a tab's outer corner follows it, its inner corner is rounded */
const TAB_OUTER = 12
const TAB_INNER = 10
const TAB_HEIGHT = 24
const TAB_TEXT = "text-[11px] font-bold leading-[14px] text-white"
/** A compact card (compactCard: a phone's small cards, four across): lower tabs a size smaller, so the cover stays the picture */
const TAB_HEIGHT_COMPACT = 20
const TAB_INNER_COMPACT = 8
const TAB_TEXT_COMPACT = "text-[10px] font-bold leading-[12px] text-white"
const DUB_TEXT = "text-[10px] font-bold leading-[12px] text-white"
const TAB_QUIET = { color: "rgba(255,255,255,0.72)" }

/** Whether the cover shows DUB: a dub streamed online or listed by MAL-Dubs */
export function useCoverDub(media: Pick<Media, "id" | "idMal">, anime: boolean) {
    const counts = useAtomValue(onlinestreamSubDubCountsAtom)
    const englishDub = useEnglishDub(anime ? media.idMal : null)
    return anime && ((counts[String(media.id)]?.dub ?? 0) > 0 || englishDub)
}

/** The tab's words; a count ("8/10", "Ep 9/12") with the part after the slash quieter */
function TabLabel({ text, compact = false }: { text: string, compact?: boolean }) {
    const at = text.lastIndexOf("/")
    const className = compact ? TAB_TEXT_COMPACT : TAB_TEXT
    // the inner text names its size again: Text sets 15dp of its own, also inside another one
    return <Text numberOfLines={1} textBreakStrategy="simple" className={className} style={TABULAR}>
        {at > 0 ? <>{text.slice(0, at)}<Text className={cn(className, "font-semibold")} style={TAB_QUIET}>{text.slice(at)}</Text></> : text}
    </Text>
}

/**
 * The cover's marks: tabs that grow out of the cover's corners, one per corner (coverCorners). Top
 * left the AniList score as 0-10 (with the library mark), top right what it is ("S4" by the prequel chain or title, MOV, SPC, OVA, MV), lower
 * left the card's own mark with the progress, the aired episode or "Releasing", lower right DUB where a dub is known
 * (subtitles alone get no mark). Which of them a card shows, at which padding, says coverFit for its width and the system's text size.
 */
export function CoverBadges({ media, type, badge, badgeIcon: BadgeIcon, badgeFirst = true, tag, tagKind, inLibrary = false, foreign = false, compact = false, width = 0, group }: {
    media: Media
    type: "anime" | "manga"
    /** the card's own mark in the accent (new episodes, unread chapters, the unwatched count), in the lower left tab before the tag */
    badge?: string
    badgeIcon?: React.ComponentType<{ size?: number, color?: string }>
    /** the badge goes before the progress where room is short: news does, the unwatched count does not */
    badgeFirst?: boolean
    /** the lower left tab: the progress ("8/10"), the aired episode or "Releasing" */
    tag?: string
    /** what `tag` is; by default a bare count is the progress, words with a number the episode, any other word a status */
    tagKind?: "progress" | "episode" | "status"
    /** the title has local files (the library mark, in the score's tab) */
    inLibrary?: boolean
    foreign?: boolean
    /** a compact card (compactCard): lower tabs, smaller type, one mark lower left */
    compact?: boolean
    /** the card's width (dp); without it every mark is drawn */
    width?: number
    /** a series group's parts (My lists): the tab spans their seasons ("S1-3"), not the head's alone */
    group?: readonly BadgeMedia[]
}) {
    const t = useTr()
    const accent = tabInk(useThemeColors().smAccent)
    const look = useCardLook()
    const anime = type === "anime" && !foreign
    const dub = useCoverDub(media, anime)
    const fontScale = useWindowDimensions().fontScale
    // "Hide audience score" (Settings > App > Content) hides the score tab too
    const hideScore = !!useServerStatus()?.settings?.anilist?.hideAudienceScore
    const season = useCoverBadge(media, anime, group)
    const kind = tagKind ?? coverTagKind(tag)
    const fit = coverFit({
        width, chips: look.chips, inset: look.chips ? look.chipInset : 0, compact, fontScale,
        library: inLibrary, score: hideScore ? null : coverScore(media.meanScore, t("en", "de") === "de"), season: season ?? null,
        badge: badge ?? null, badgeIcon: !!BadgeIcon, badgeFirst, tag: tag ?? null, counted: kind !== "status",
        // nothing to hear yet of an announced title; a group's head may be one while its parts have aired
        dub: dub && (media.status !== "NOT_YET_RELEASED" || !!group),
    })
    const { corners } = coverCorners({ library: fit.library, score: !!fit.score, season: !!fit.season, badge: !!fit.badge, [kind]: !!fit.tag, dub: fit.dub })
    const size = coverMarkSize({ chips: look.chips, compact, width })
    if (look.chips) return <CoverChips look={look} fit={fit} size={size} corners={corners} compact={compact} fontScale={fontScale} BadgeIcon={BadgeIcon} />
    const height = coverMarkHeight(compact ? TAB_HEIGHT_COMPACT : TAB_HEIGHT, compact ? 12 : 14, fontScale), inner = compact ? TAB_INNER_COMPACT : TAB_INNER
    const tabText = compact ? TAB_TEXT_COMPACT : TAB_TEXT
    const tab = { height, backgroundColor: TAB_GROUND }
    const left = { ...tab, flexShrink: 1, minWidth: 0, marginRight: size.between, gap: size.gap }
    return <>
        {(!!corners.topLeft || !!corners.topRight) && <View pointerEvents="none" style={{ height }} className="absolute left-0 right-0 top-0 flex-row justify-between">
            {corners.topLeft ? <View accessibilityLabel={[fit.library ? t("In library", "In Bibliothek") : "", fit.score ? t(`Score ${fit.score}`, `Wertung ${fit.score}`) : ""].filter(Boolean).join(", ")}
                style={{ ...left, paddingHorizontal: fit.topPad, borderTopLeftRadius: TAB_OUTER, borderBottomRightRadius: inner }}
                className="flex-row items-center">
                {fit.library && <Library size={size.icon} color="#ffffff" strokeWidth={2.5} />}
                {!!fit.score && <Star size={size.star} color="#f5c518" fill="#f5c518" />}
                {!!fit.score && <Text numberOfLines={1} className={tabText} style={TABULAR}>{fit.score}</Text>}
            </View> : <View />}
            {!!corners.topRight && <View style={{ ...tab, flexShrink: 0, paddingHorizontal: fit.topPad, borderTopRightRadius: TAB_OUTER, borderBottomLeftRadius: inner }}
                className="justify-center">
                <Text numberOfLines={1} className={tabText} style={TABULAR}>{fit.season}</Text>
            </View>}
        </View>}
        {(!!corners.bottomLeft || !!corners.bottomRight) && <View pointerEvents="none" style={{ height }} className="absolute bottom-0 left-0 right-0 flex-row items-end justify-between">
            {corners.bottomLeft ? <View style={{ ...left, paddingHorizontal: fit.bottomPad, borderBottomLeftRadius: TAB_OUTER, borderTopRightRadius: inner }}
                className="flex-row items-center">
                {!!fit.badge && <View style={{ flexShrink: 1, minWidth: 0, gap: size.gap }} className="flex-row items-center">
                    {!!BadgeIcon && <BadgeIcon size={size.icon} color={accent} />}
                    <Text numberOfLines={1} textBreakStrategy="simple" className={cn("shrink", tabText)} style={{ ...TABULAR, color: accent }}>{fit.badge}</Text>
                </View>}
                {!!fit.badge && !!fit.tag && <View className="h-2.5 w-px" style={{ backgroundColor: "rgba(255,255,255,0.4)" }} />}
                {!!fit.tag && <View style={{ flexShrink: 0 }}><TabLabel text={fit.tag} compact={compact} /></View>}
            </View> : <View />}
            {!!corners.bottomRight && <View style={{ flexShrink: 0, height, paddingHorizontal: size.dubPad, backgroundColor: "#8b55e0", borderTopLeftRadius: inner, borderBottomRightRadius: TAB_OUTER }}
                className="justify-center">
                <Text className={DUB_TEXT}>DUB</Text>
            </View>}
        </View>}
    </>
}

/**
 * the cover's marks as chips inset from its edges (the template's "Dub" / "New ep 9" chips), each in
 * its own capsule, the same corners as the tabs (coverCorners). The card's own mark (new episodes, unread chapters) is filled
 * in the accent; score, season, progress and DUB stay dark with a fine rim, so the accent marks the one thing to act on.
 */
function CoverChips({ look, fit, size, corners, compact, fontScale, BadgeIcon }: {
    look: CardLook
    fit: CoverFit
    size: ReturnType<typeof coverMarkSize>
    corners: ReturnType<typeof coverCorners>["corners"]
    compact: boolean
    fontScale: number
    BadgeIcon?: React.ComponentType<{ size?: number, color?: string }>
}) {
    const t = useTr()
    const ink = chipInk(useThemeColors().smAccent)
    const height = coverMarkHeight(compact ? 18 : 22, compact ? 12 : 14, fontScale)
    const chip = { height, borderRadius: height / 2, backgroundColor: look.chipGround, borderWidth: size.border, borderColor: look.chipRim }
    const tabText = compact ? TAB_TEXT_COMPACT : TAB_TEXT
    const row = { left: look.chipInset, right: look.chipInset, height, gap: size.between }
    return <>
        {(!!corners.topLeft || !!corners.topRight) && <View pointerEvents="none" style={{ ...row, top: look.chipInset }} className="absolute flex-row justify-between">
            {corners.topLeft ? <View accessibilityLabel={[fit.library ? t("In library", "In Bibliothek") : "", fit.score ? t(`Score ${fit.score}`, `Wertung ${fit.score}`) : ""].filter(Boolean).join(", ")}
                style={{ ...chip, flexShrink: 1, minWidth: 0, gap: size.gap, paddingHorizontal: fit.topPad }} className="flex-row items-center">
                {fit.library && <Library size={size.icon} color="#ffffff" strokeWidth={2.5} />}
                {!!fit.score && <Star size={size.star} color="#f5c518" fill="#f5c518" />}
                {!!fit.score && <Text numberOfLines={1} className={tabText} style={TABULAR}>{fit.score}</Text>}
            </View> : <View />}
            {!!corners.topRight && <View style={{ ...chip, flexShrink: 0, paddingHorizontal: fit.topPad }} className="justify-center">
                <Text numberOfLines={1} className={tabText} style={TABULAR}>{fit.season}</Text>
            </View>}
        </View>}
        {(!!corners.bottomLeft || !!corners.bottomRight) && <View pointerEvents="none" style={{ ...row, bottom: look.chipInset }} className="absolute flex-row items-end justify-between">
            {corners.bottomLeft ? <View style={{ flexShrink: 1, minWidth: 0, gap: size.between }} className="flex-row items-center">
                {!!fit.badge && <View style={{ height, borderRadius: height / 2, flexShrink: 1, minWidth: 0, gap: size.gap, paddingHorizontal: fit.bottomPad }} className="flex-row items-center bg-sm-accent">
                    {!!BadgeIcon && <BadgeIcon size={size.icon} color={ink} />}
                    <Text numberOfLines={1} textBreakStrategy="simple" className={cn("shrink", tabText)} style={{ ...TABULAR, color: ink }}>{fit.badge}</Text>
                </View>}
                {!!fit.tag && <View style={{ ...chip, flexShrink: 0, paddingHorizontal: fit.bottomPad }} className="justify-center"><TabLabel text={fit.tag} compact={compact} /></View>}
            </View> : <View />}
            {!!corners.bottomRight && <View style={{ ...chip, flexShrink: 0, paddingHorizontal: size.dubPad }} className="justify-center">
                <Text className={DUB_TEXT}>DUB</Text>
            </View>}
        </View>}
    </>
}

/** The progress as a thin line just under the cover, in the gap over the title: nothing on the cover runs into it */
export function CoverProgressLine({ percent }: { percent: number }) {
    return <View pointerEvents="none" style={{ top: "100%", marginTop: 2 }} className="absolute left-0 right-0 h-[3px] overflow-hidden rounded-full bg-sm-surface-control">
        <View style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} className="h-full rounded-full bg-sm-accent-strong" />
    </View>
}
