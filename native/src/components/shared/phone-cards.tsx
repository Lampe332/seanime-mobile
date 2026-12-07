import type { AL_BaseAnime, AL_BaseManga } from "@/api/generated/types"
import { CardMenu, type CardMenuAnchor, type CardMenuItem } from "@/components/shared/card-menu"
import { cn } from "@/components/ui/core/styling"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { partClass } from "@/lib/theme/glass-parts"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { type Translate, useTr } from "@/lib/app-language"
import { getImageUrl } from "@/lib/server/assets"
import { posterImageOf } from "@/lib/helpers/media-images"
import { useThemeColors } from "@/lib/theme/appearance"
import { usePart } from "@/lib/theme/use-ui-settings"
import { cardLook, cardTextRoom, chipInk, type CardLook } from "@/components/shared/card-look"
import { GlassTile, useOnTile } from "@/components/shared/glass-tile"
import { tileInner } from "@/components/shared/glass-tile-metrics"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { useMediaPreviewModal } from "@/main/_features/media/_containers/media-preview-phone"
import { cardAudioTabWidth, cardPillFit, coverChipsFit, mediaEntryHref } from "@/main/_features/media/_lib/media-card"
import { seasonYearLabel as mediaSeasonYearLabel } from "@/main/_features/media/_lib/media-labels"
import { getAnimeLibraryEntryAtom } from "@/main/_atoms/anime-library-collection.atoms"
import { usePlaylistMenuItem } from "@/main/_features/playlists/_components/playlist-menu-item"
import { usePluginCardMenuItems } from "@/main/_features/plugin/plugin-actions"
import { useCardListItems } from "@/main/_features/media/_containers/use-card-list-items"
import type { CardListState } from "@/main/_features/media/_lib/card-list-actions"
import { useAtomValue } from "jotai"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { cardSizeFactor, compactCard, emptyStateHeight, featureCardWidth, featureGap, gridLayout, rowCoverWidth } from "@/components/shared/cover-layout"
import { cardSizeAtom } from "@/lib/card-size-setting"
import { useRowFit } from "@/main/_features/media/_components/media-card-row"
import { useNetInfo } from "@react-native-community/netinfo"
import { Image } from "expo-image"
import Check from "lucide-react-native/icons/check"
import Eye from "lucide-react-native/icons/eye"
import Library from "lucide-react-native/icons/library"
import Star from "lucide-react-native/icons/star"
import { coverCorners, coverScore, useEnglishDub, type BadgeMedia } from "@/main/_features/media/_lib/cover-badges"
import { useCoverBadge } from "@/main/_features/media/_lib/cover-season"
import { __onlinestream_subDubCountsAtom } from "@/main/onlinestream/_lib/onlinestream.atoms"
import React from "react"
import { PixelRatio, Pressable, ScrollView, type ScrollViewInstance, useWindowDimensions, View } from "react-native"
import Animated from "react-native-reanimated"
import { useCoverFlightSource } from "@/components/shared/cover-flight"
import { useImageFade } from "@/components/ui/core/image-fade"
import { usePressScale } from "@/components/ui/core/press"
import { SCALE } from "@/lib/motion"
import { isTvmazeId } from "@/core/tvmaze/tvmaze"

/*
 * The cover parts of the phone kit (phone-screen.css) that Discover and Search share:
 *   PhoneCoverCard  `.ps-card`: the 2:3 cover with the accent mark top right (`.ps-badge`), the plain one bottom left
 *                   (`.ps-tag`), the progress line on top; title (13dp, two lines) and one quiet line under it
 *   PhoneSection    `.ps-section`: Home's 20dp heading with a quiet count, one text action on the right, a note under it
 *   ChipRow         `.ps-chips`: pills in one row that scrolls sideways on its own; the chosen one stays in sight
 *   PhoneEmpty      `.ps-empty`: what is missing, why, and up to two ways on
 *   bones           `.ps-loading`: the final layout as flat blocks (feature, cover row, grid)
 */

type Media = AL_BaseAnime | AL_BaseManga

/**
 * Android's font size zooms the text, not the lengths (`--ps-text-zoom`): covers grow with it, so large text gets fewer,
 * wider cards instead of squeezed titles.
 */
export function useTextZoom() {
    return PixelRatio.getFontScale()
}

export function useRowCoverWidth() {
    const { width } = useWindowDimensions()
    const { rail } = useTabletLayout()
    const factor = cardSizeFactor(useAtomValue(cardSizeAtom))
    return rowCoverWidth(width, rail, useTextZoom(), factor)
}

/**
 * The grid of covers (`.ps-grid`): columns of at least 100dp (78dp × zoom) with 12dp between; tablet 8.75rem and 16dp.
 * "Card size" (settings → Appearance, per device) scales that least width.
 */
export function useGridColumns(contentWidth: number) {
    const { rail } = useTabletLayout()
    const factor = cardSizeFactor(useAtomValue(cardSizeAtom))
    return gridLayout(contentWidth, rail, useTextZoom(), factor)
}

export const SEASON_LABELS: Record<string, [string, string]> = {
    WINTER: ["Winter", "Winter"], SPRING: ["Spring", "Frühling"], SUMMER: ["Summer", "Sommer"], FALL: ["Fall", "Herbst"],
}

export const MEDIA_STATUS_LABELS: Record<string, [string, string]> = {
    FINISHED: ["Finished", "Abgeschlossen"], RELEASING: ["Releasing", "Läuft"], NOT_YET_RELEASED: ["Upcoming", "Demnächst"],
    HIATUS: ["Hiatus", "Pausiert"], CANCELLED: ["Cancelled", "Abgebrochen"],
}

/** "Fall 2026", in the app language; empty when AniList knows neither. */
export function seasonYearLabel(t: Translate, media: { season?: string | null, seasonYear?: number | null, startDate?: { year?: number | null } | null }) {
    return mediaSeasonYearLabel(t, media)
}

/** The last data a query had, so a refetch or a new key keeps the screen instead of showing bones again. */
export function useLastData<T>(data: T | undefined): T | undefined {
    const [last, setLast] = React.useState(data)
    if (data !== undefined && data !== last) setLast(data)
    return data ?? last
}

/** "No internet connection, so …" while the phone is offline, else the plain sentence (`offlineAware`). */
export function useOfflineAware() {
    const t = useTr()
    const offline = useNetInfo().isConnected === false
    return React.useCallback((plain: [string, string], whenOffline: [string, string]) => offline ? t(...whenOffline) : t(...plain), [offline, t])
}

export type CoverCardProps = {
    media: Media
    type: "anime" | "manga"
    width: number
    blurAdult: boolean
    progress?: { value: number, total: number }
    /** accent mark top right: new episodes, in the library, the user's score */
    badge?: string
    /** plain mark bottom left: progress, episode, airing / upcoming */
    tag?: string
    meta?: React.ReactNode
    metaTone?: "accent"
    /** the card's accessible name when the parts alone would be unclear */
    label?: string
    /** a mark in front of the line (Search: the library icon) */
    metaIcon?: React.ReactNode
    /** the library mark top left (My lists: titles with local files, the desktop card's library badge) */
    inLibrary?: boolean
    /** long-press items after Preview (My lists: Continue) */
    menuItems?: CardMenuItem[]
    /**
     * The title is on the user's AniList list (My lists: every card). "Add to playlist" then only needs a streaming source,
     * as 2.0.32's lists-phone.tsx (`canStream || library`); else the library entry decides.
     */
    onList?: boolean
    /** My lists: the card's list entry, for "+1" and "Continue reading" without asking the collections (use-card-list-items.ts) */
    listEntry?: CardListState
    /** My lists' series groups: the number of parts, drawn as the edges of the covers stacked behind this one */
    stack?: number
    /** My lists' series groups: the parts by start date, for the seasons tab top right ("S1-3") */
    group?: readonly BadgeMedia[]
    /** A tap does this instead of opening the title's page (My lists: a series group opens its parts) */
    onOpen?: () => void
    /** the title keeps room for two lines in Classic too (My lists' grid, #18: the cards of a row end level) */
    reserveTitle?: boolean
}

/**
 * A tap opens the anime page (`/entry?id=`) or the manga page (`/manga/entry?id=`), a long press the card menu with
 * Preview, the caller's items and, for anime of the library, "Add to playlist" (2.14), as Home's cards.
 */
/** Part "cards" (4.6.0, 10c): the one switch point of the cards' look, Classic or New (card-look.ts) */
export const useCardLook = (): CardLook => cardLook(usePart("cards"))

export const PhoneCoverCard = React.memo(function PhoneCoverCard({ media, type, width: outerWidth, blurAdult, progress, badge, tag, meta, metaTone, label, metaIcon, inLibrary, menuItems, onList, listEntry, stack = 0, group, onOpen, reserveTitle }: CoverCardProps) {
    const t = useTr()
    // New brings its own tile unless the screen set one (Discover, Downloads New); the card inside is the tile's inner width
    const look = useCardLook()
    const tiled = look.tile && !useOnTile()
    const width = tiled ? tileInner(outerWidth) : outerWidth
    const coverRadius = look.coverRadius(width)
    const [menuAt, setMenuAt] = React.useState<CardMenuAnchor | null>(null)
    const closeMenu = React.useCallback(() => setMenuAt(null), [])
    const title = media.title?.userPreferred || media.title?.romaji || media.title?.english || ""
    const veiled = blurAdult && !!media.isAdult
    const shownProgress = !!progress && progress.total > 0 && progress.value > 0
    const hasMeta = meta != null && meta !== ""
    // the cover gives way under the finger and flies into the page it opens (cover-flight.tsx); a blurred one does not fly
    const coverUri = getImageUrl(posterImageOf(media.coverImage))
    const { coverRef, onLoad: onCoverLoad, hidden: coverHidden, open: openEntry } = useCoverFlightSource(media.id, veiled ? "" : coverUri, getImageUrl(media.coverImage?.extraLarge || media.coverImage?.large || ""))
    // a phone's small cards (four across): lower tabs and a smaller title, the tablet as before
    const compact = compactCard(width, useTabletLayout().isTablet)
    const room = cardTextRoom(look, compact, { reserveTitle })
    const press = usePressScale(SCALE.pressCard)
    const fade = useImageFade()
    // a title of TVmaze (negative id) has no AniList list, library or preview: a tap opens it, nothing more
    const foreign = isTvmazeId(media.id)

    const card = (
        <Animated.View style={[{ width }, press.animatedStyle]}>
        <Pressable
            accessibilityRole={onOpen ? "button" : "link"}
            accessibilityLabel={label ?? [title, typeof meta === "string" ? meta : ""].filter(Boolean).join(", ")}
            accessibilityHint={foreign ? undefined : t("Long press for more", "Lange drücken für mehr")}
            onPress={() => onOpen ? onOpen() : openEntry(mediaEntryHref(type, media.id))}
            onPressIn={press.pressIn}
            onPressOut={press.pressOut}
            onLongPress={foreign ? undefined : event => setMenuAt({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY })}
            delayLongPress={500}
            className="gap-1"
        >
            {!foreign && !!menuAt && <CoverCardMenu anchor={menuAt} title={title} onClose={closeMenu} media={media} type={type}
                menuItems={menuItems} onList={onList} listEntry={listEntry} openEntry={openEntry} />}
            {/* only the progress line needs the clip; the picture and the veil carry the radius themselves */}
            <View ref={coverRef} collapsable={false} className="aspect-[2/3] w-full bg-sm-surface-control" style={{ borderRadius: coverRadius, marginBottom: look.titleGap - 4 }}>
                {/* a series group: two cover edges peek out above, behind the head's cover (no corner of its own) */}
                {stack > 1 && <>
                    <View pointerEvents="none" className="absolute rounded-t-[10px] bg-sm-text-subtle opacity-30" style={{ top: -8, left: 14, right: 14, height: 16 }} />
                    <View pointerEvents="none" className="absolute rounded-t-[11px] bg-sm-text-subtle opacity-60" style={{ top: -4, left: 7, right: 7, height: 16 }} />
                </>}
                <Image
                    source={coverUri}
                    recyclingKey={String(media.id)}
                    cachePolicy="memory-disk"
                    contentFit="cover"
                    transition={fade}
                    onLoad={onCoverLoad}
                    blurRadius={veiled ? 24 : 0}
                    style={{ position: "absolute", inset: 0, borderRadius: coverRadius, opacity: coverHidden ? 0 : veiled ? 0.8 : 1 }}
                    accessibilityIgnoresInvertColors
                />
                {!(media.coverImage?.large || media.coverImage?.extraLarge) && <View className="absolute inset-0 items-center justify-center">
                    <Text accessibilityLabel={t("No cover", "Kein Cover")} className="text-sm-text-subtle">◇</Text>
                </View>}
                {veiled && <View pointerEvents="none" className="absolute inset-0 bg-black/30" style={{ borderRadius: coverRadius }} />}
                {/* a narrow card (three across) has room for the progress or the new-episodes count beside SUB/DUB, not both: the
                    progress wins ("3/8" already says five are waiting) */}
                <CoverBadges media={media} type={type} badge={width < NARROW_CARD && !!tag ? undefined : badge} tag={tag} inLibrary={inLibrary} foreign={foreign}
                    narrow={width < NARROW_CARD} compact={compact} width={width} group={stack > 1 ? group : undefined} />
                {/* the progress under the cover (4.6.0): on the picture it ran under the corner tabs */}
                {shownProgress && <CoverProgressLine percent={(100 * progress!.value) / progress!.total} />}
            </View>
            {/* Stresstest 15: New's text room is fixed (two title lines and the date line), the date right under the title */}
            <View className="gap-1" style={room.box ? { minHeight: room.box } : undefined}>
            <Text numberOfLines={2} textBreakStrategy="simple" className={cn("font-medium", compact ? "text-[12px] leading-[16px]" : "text-[13px] leading-[18px]")}
                style={room.title ? { minHeight: room.title } : undefined}>{breakableTitle(title)}</Text>
            {hasMeta && (
                <View className="flex-row items-center">
                    {metaIcon}
                    {typeof meta === "string"
                        ? <YearEndText text={meta} className={cn("text-xs", metaTone === "accent" ? "font-semibold text-sm-accent" : "text-sm-text-subtle")} style={TABULAR} />
                        : <Text numberOfLines={1} textBreakStrategy="simple" className={cn("shrink text-xs", metaTone === "accent" ? "font-semibold text-sm-accent" : "text-sm-text-subtle")}
                            style={TABULAR}>{meta}</Text>}
                </View>
            )}
            </View>
        </Pressable>
        </Animated.View>
    )
    return tiled ? <GlassTile width={outerWidth}>{card}</GlassTile> : card
})

/**
 * The long-press menu of a cover card, mounted only while it is open: its list, playlist and plugin items (and their
 * subscriptions) cost nothing for the many closed cards of a scrolling grid.
 */
function CoverCardMenu({ anchor, title, onClose, media, type, menuItems, onList, listEntry, openEntry }: {
    anchor: CardMenuAnchor
    title: string
    onClose: () => void
    media: Media
    type: "anime" | "manga"
    menuItems?: CardMenuItem[]
    onList?: boolean
    listEntry?: CardListState
    openEntry: (href: string) => void
}) {
    const t = useTr()
    const { setPreviewModalMediaId } = useMediaPreviewModal()
    // "Add to playlist" on the library's terms (search-phone.tsx): the anime's library entry decides
    const libraryEntry = useAtomValue(getAnimeLibraryEntryAtom(media.id))
    const playlistItem = usePlaylistMenuItem(media.id, type, { local: !!libraryEntry?.libraryData || !!libraryEntry?.nakamaLibraryData, onList: onList ?? !!libraryEntry?.listData })
    const pluginItems = usePluginCardMenuItems(type, media)
    // "Add to list" / "On your list", "+1", My lists' "Continue reading" (card-list-actions.ts)
    const listItems = useCardListItems(media, type, openEntry, listEntry)
    return <CardMenu anchor={anchor} title={title} onClose={onClose}
        items={[{ id: "preview", label: t("Preview", "Vorschau"), icon: Eye, onPress: () => setPreviewModalMediaId(media.id, type) },
            ...(menuItems ?? []), ...listItems, ...(playlistItem ? [playlistItem] : []), ...pluginItems]} />
}

/** Below this width (dp) a card is too narrow for the new-episodes count and the progress side by side (S22, 3 across ~117dp) */
const NARROW_CARD = 150

/** `.ps-badge` / `.ps-tag`: a dark pill on the cover, so it reads on any picture. */
const TABULAR = { fontVariant: ["tabular-nums" as const] }

/** Lets a title wrap after "×", "・" or "/" ("NARUTO×UT") instead of the word being cut anywhere when it does not fit */
export function breakableTitle(title: string) {
    return title.replace(/([×・/])(?=\S)/g, "$1​")
}

/**
 * A one-line meta ending in a year ("Summer 2024", "Special · 2019"): on a narrow card (four columns) the front shortens,
 * the year stays whole. The parent is a row.
 */
export function YearEndText({ text, className, style }: { text: string, className?: string, style?: React.ComponentProps<typeof Text>["style"] }) {
    const match = /^(.*\S)\s+((?:19|20)\d{2})$/.exec(text)
    if (!match) return <Text numberOfLines={1} textBreakStrategy="simple" className={cn("shrink", className)} style={style}>{text}</Text>
    return <>
        <Text numberOfLines={1} textBreakStrategy="simple" className={cn("shrink", className)} style={style}>{match[1]}</Text>
        <Text numberOfLines={1} className={className} style={style}>{" " + match[2]}</Text>
    </>
}

/** The cover's corner radius (rounded-surface-sm): a tab's outer corner follows it, its inner corner is rounded */
const TAB_OUTER = 12
const TAB_INNER = 10
/** every tab alike (4.6.0, Nick): dark, the cover showing through a little, white text that reads on any picture */
const TAB_GROUND = "rgba(12,12,14,0.72)"
const TAB_HEIGHT = 24
const TAB_TEXT = "text-[11px] font-bold leading-[14px] text-white"
/** A compact card (compactCard: a phone's small cards, four across): lower tabs a size smaller, so the cover stays the picture */
const TAB_HEIGHT_COMPACT = 20
const TAB_INNER_COMPACT = 8
const TAB_TEXT_COMPACT = "text-[10px] font-bold leading-[12px] text-white"
const TAB_QUIET = { color: "rgba(255,255,255,0.72)" }

/** Whether the cover's audio tab shows DUB beside SUB: a dub streamed online or listed by MAL-Dubs */
export function useCoverDub(media: Pick<Media, "id" | "idMal">, anime: boolean) {
    const counts = useAtomValue(__onlinestream_subDubCountsAtom)
    const englishDub = useEnglishDub(anime ? media.idMal : null)
    return anime && ((counts[String(media.id)]?.dub ?? 0) > 0 || englishDub)
}

/** The tab's words; a count ("8/10", "Ep 9/12") with the part after the slash quieter */
function TabLabel({ text, small = false, compact = false }: { text: string, small?: boolean, compact?: boolean }) {
    const at = text.lastIndexOf("/")
    return <Text numberOfLines={1} textBreakStrategy="simple" className={cn(compact ? TAB_TEXT_COMPACT : TAB_TEXT, small && !compact && "text-[10px]")} style={TABULAR}>
        {at > 0 ? <>{text.slice(0, at)}<Text className={cn("font-semibold", compact ? "text-[9px] leading-[12px]" : small ? "text-[10px] leading-[14px]" : "text-[11px] leading-[14px]")} style={TAB_QUIET}>{text.slice(at)}</Text></> : text}
    </Text>
}

/**
 * The cover's marks (4.5.1, 4.6.0, Nick): tabs that grow out of the cover's corners, one per corner (coverCorners). Top
 * left the AniList score as 0-10 (with the library mark), top right what it is ("S4" by the prequel chain or title, MOV, SPC, OVA, MV), lower
 * left the card's own mark with the progress, the aired episode or "Releasing", lower right SUB (and DUB where a dub is
 * known). The two tabs of an edge share one row and the left one gives way (shrinks), so they never overlap.
 */
export function CoverBadges({ media, type, badge: fullBadge, badgeIcon: BadgeIcon, tag: fullTag, tagKind, inLibrary = false, foreign = false, narrow: narrowProp = false, compact = false, width = 0, group }: {
    media: Media
    type: "anime" | "manga"
    /** the card's own mark in the accent (new episodes, unread chapters), in the lower left tab before the tag */
    badge?: string
    badgeIcon?: React.ComponentType<{ size?: number, color?: string }>
    /** the lower left tab: the progress ("8/10"), the aired episode or "Releasing" */
    tag?: string
    /** what `tag` is; by default a count is the progress, any other word a status */
    tagKind?: "progress" | "episode" | "status"
    /** the title has local files (the library mark, in the score's tab) */
    inLibrary?: boolean
    foreign?: boolean
    /** a card about three across: tighter tabs, "44/170" a size smaller, and a longer progress keeps only its own count ("112/1100" → "112") */
    narrow?: boolean
    /** a compact card (compactCard): lower tabs, smaller type and tighter padding; implies `narrow` */
    compact?: boolean
    /** the card's width (dp): a compact card measures its lower left tab against it beside SUB or SUB DUB (cardPillFit) */
    width?: number
    /** a series group's parts (My lists): the tab spans their seasons ("S1-3"), not the head's alone */
    group?: readonly BadgeMedia[]
}) {
    const t = useTr()
    const accent = useThemeColors().smAccent
    const look = useCardLook()
    const narrow = narrowProp || compact
    const anime = type === "anime" && !foreign
    const dub = useCoverDub(media, anime)
    const fontScale = useWindowDimensions().fontScale
    // a compact card shows the longest form beside SUB / SUB DUB ("11/12" or "11"), measured, never a cut "1…" (P18)
    const counted = !!fullTag && (tagKind ? tagKind !== "status" : /^\d+(\/\S*)?$/.test(fullTag))
    const fit = compact && width > 0 && (counted || !!fullBadge)
        ? cardPillFit(width, fullBadge ?? null, counted ? fullTag! : null, fontScale, anime ? cardAudioTabWidth(dub, fontScale) : 0, true) : null
    const badge = fit && !fit.top && counted ? undefined : fullBadge
    const fittedTag = fit && counted ? fit.label ?? fullTag
        : narrow && fullTag && fullTag.length > 7 && /^\d+\//.test(fullTag) ? fullTag.split("/")[0] : fullTag
    // a compact anime card: a status word ("Releasing") beside SUB DUB ends in "…", so it stays off the cover (S22, Small)
    const tag = compact && anime && !counted && !!fittedTag && fittedTag.length > 6 ? undefined : fittedTag
    // three across, "44/170" fits beside SUB DUB only a size smaller (S22)
    const smallTag = narrow && !!tag && tag.length >= 6
    // "Hide audience score" (Settings > App > Content) hides the score tab too
    const hideScore = !!useServerStatus()?.settings?.anilist?.hideAudienceScore
    const score = hideScore ? null : coverScore(media.meanScore, t("en", "de") === "de")
    const season = useCoverBadge(media, anime, group)
    const kind = tagKind ?? (tag && /^\d+(\/\S*)?$/.test(tag) ? "progress" : "status")
    const { corners } = coverCorners({ library: inLibrary, score: !!score, season: !!season, badge: !!badge, [kind]: !!tag, audio: anime })
    const height = compact ? TAB_HEIGHT_COMPACT : TAB_HEIGHT, inner = compact ? TAB_INNER_COMPACT : TAB_INNER
    const tabText = compact ? TAB_TEXT_COMPACT : TAB_TEXT
    const tab = { height, backgroundColor: TAB_GROUND }
    if (look.chips) {
        // Stresstest 3: the chips take the longest form that fits whole at this card's width (coverChipsFit), never "…"
        const chipTag = counted ? fullTag ?? null : tag ?? null
        const fitted = width > 0 ? coverChipsFit({ width, inset: look.chipInset, compact, fontScale, library: inLibrary, score, season: season ?? null,
            badge: fullBadge ?? null, tag: chipTag, counted, audio: anime, dub }) : null
        const chips = fitted ?? { library: inLibrary, score, season: season ?? null, badge: badge ?? null, tag: tag ?? null, topPad: undefined, bottomPad: undefined, audio: anime }
        const chipKind = tagKind ?? (chips.tag && /^\d+(\/\S*)?$/.test(chips.tag) ? "progress" : "status")
        const fittedCorners = coverCorners({ library: chips.library, score: !!chips.score, season: !!chips.season, badge: !!chips.badge,
            [chipKind]: !!chips.tag, audio: chips.audio }).corners
        return <CoverChips look={look} corners={fittedCorners} compact={compact} inLibrary={chips.library} score={chips.score} season={chips.season}
            badge={chips.badge ?? undefined} BadgeIcon={BadgeIcon} tag={chips.tag ?? undefined} smallTag={narrow && !!chips.tag && chips.tag.length >= 6} dub={dub}
            topPad={chips.topPad} bottomPad={chips.bottomPad} />
    }
    return <>
        {(!!corners.topLeft || !!corners.topRight) && <View pointerEvents="none" style={{ height }} className="absolute left-0 right-0 top-0 flex-row justify-between">
            {corners.topLeft ? <View accessibilityLabel={[inLibrary ? t("In library", "In Bibliothek") : "", score ? t(`Score ${score}`, `Bewertung ${score}`) : ""].filter(Boolean).join(", ")}
                style={{ ...tab, flexShrink: 1, minWidth: 0, marginRight: 2, borderTopLeftRadius: TAB_OUTER, borderBottomRightRadius: inner }}
                className={cn("flex-row items-center", compact ? "gap-0.5 pl-[6px] pr-[6px]" : "gap-1 pl-[8px] pr-[9px]")}>
                {inLibrary && <Library size={compact ? 10 : 12} color="#ffffff" strokeWidth={2.5} />}
                {inLibrary && !!score && <View className="w-0.5" />}
                {!!score && <Star size={compact ? 9 : 11} color="#f5c518" fill="#f5c518" />}
                {!!score && <Text className={tabText} style={TABULAR}>{score}</Text>}
            </View> : <View />}
            {!!corners.topRight && <View style={{ ...tab, flexShrink: 0, borderTopRightRadius: TAB_OUTER, borderBottomLeftRadius: inner }}
                className={cn("justify-center", compact ? "pl-[6px] pr-[6px]" : "pl-[9px] pr-[8px]")}>
                <Text className={tabText} style={TABULAR}>{season}</Text>
            </View>}
        </View>}
        {(!!corners.bottomLeft || !!corners.bottomRight) && <View pointerEvents="none" style={{ height }} className="absolute bottom-0 left-0 right-0 flex-row items-end justify-between">
            {corners.bottomLeft ? <View style={{ ...tab, flexShrink: 1, minWidth: 0, marginRight: 2, borderBottomLeftRadius: TAB_OUTER, borderTopRightRadius: inner }}
                className={cn("flex-row items-center", compact ? "gap-1 pl-[5px] pr-[5px]" : narrow ? "gap-1.5 pl-[6px] pr-[6px]" : "gap-1.5 pl-[8px] pr-[9px]")}>
                {!!badge && <View style={{ flexShrink: 1, minWidth: 0 }} className="flex-row items-center gap-1">
                    {!!BadgeIcon && <BadgeIcon size={compact ? 10 : 12} color={accent} />}
                    <Text numberOfLines={1} textBreakStrategy="simple" className={cn("shrink font-bold text-sm-accent", compact ? "text-[10px] leading-[12px]" : "text-[11px] leading-[14px]")} style={TABULAR}>{badge}</Text>
                </View>}
                {!!badge && !!tag && <View className="h-2.5 w-px" style={{ backgroundColor: "rgba(255,255,255,0.4)" }} />}
                {!!tag && <View style={{ flexShrink: 0 }}><TabLabel text={tag} small={smallTag} compact={compact} /></View>}
            </View> : <View />}
            {!!corners.bottomRight && <View style={{ flexShrink: 0, height, borderTopLeftRadius: inner, borderBottomRightRadius: TAB_OUTER }}
                className="flex-row overflow-hidden">
                <View className={cn("justify-center", compact ? "pl-[4px] pr-[2px]" : narrow ? "pl-[5px] pr-[3px]" : "pl-[7px] pr-[4px]")} style={{ backgroundColor: "#4f6bed" }}>
                    <Text className={cn("font-bold text-white", compact ? "text-[9px]" : "text-[10px]")}>SUB</Text>
                </View>
                {dub && <View className={cn("justify-center", compact ? "pl-[2px] pr-[4px]" : narrow ? "pl-[3px] pr-[5px]" : "pl-[4px] pr-[7px]")} style={{ backgroundColor: "#8b55e0" }}>
                    <Text className={cn("font-bold text-white", compact ? "text-[9px]" : "text-[10px]")}>DUB</Text>
                </View>}
            </View>}
        </View>}
    </>
}

/**
 * Part "cards" New (10c): the cover's marks as chips inset from its edges (the template's "Dub" / "New ep 9" chips), each in
 * its own capsule, the same corners as the tabs (coverCorners). The card's own mark (new episodes, unread chapters) is filled
 * in the accent; score, season, progress and SUB/DUB stay dark with a fine rim, so the accent marks the one thing to act on.
 */
function CoverChips({ look, corners, compact, inLibrary, score, season, badge, BadgeIcon, tag, smallTag, dub, topPad, bottomPad }: {
    look: CardLook
    /** the rows' padding as fitted (coverChipsFit); unset, the chip's own */
    topPad?: number
    bottomPad?: number
    corners: ReturnType<typeof coverCorners>["corners"]
    compact: boolean
    inLibrary: boolean
    score: string | null
    season: string | null | undefined
    badge?: string
    BadgeIcon?: React.ComponentType<{ size?: number, color?: string }>
    tag?: string
    smallTag: boolean
    dub: boolean
}) {
    const t = useTr()
    const ink = chipInk(useThemeColors().smAccent)
    const height = compact ? 18 : 22
    const chip = { height, borderRadius: height / 2, backgroundColor: look.chipGround, borderWidth: 1, borderColor: look.chipRim }
    const pad = compact ? "px-[6px]" : "px-[8px]"
    const tabText = compact ? TAB_TEXT_COMPACT : TAB_TEXT
    const row = { left: look.chipInset, right: look.chipInset, height, gap: 4 }
    const topChip = topPad != null ? { paddingHorizontal: topPad } : null
    const bottomChip = bottomPad != null ? { paddingHorizontal: bottomPad } : null
    return <>
        {(!!corners.topLeft || !!corners.topRight) && <View pointerEvents="none" style={{ ...row, top: look.chipInset }} className="absolute flex-row justify-between">
            {corners.topLeft ? <View accessibilityLabel={[inLibrary ? t("In library", "In Bibliothek") : "", score ? t(`Score ${score}`, `Bewertung ${score}`) : ""].filter(Boolean).join(", ")}
                style={[{ ...chip, flexShrink: 1, minWidth: 0 }, topChip]} className={cn("flex-row items-center gap-1", pad)}>
                {inLibrary && <Library size={compact ? 10 : 12} color="#ffffff" strokeWidth={2.5} />}
                {!!score && <Star size={compact ? 9 : 11} color="#f5c518" fill="#f5c518" />}
                {!!score && <Text className={tabText} style={TABULAR}>{score}</Text>}
            </View> : <View />}
            {!!corners.topRight && <View style={[{ ...chip, flexShrink: 0 }, topChip]} className={cn("justify-center", pad)}>
                <Text className={tabText} style={TABULAR}>{season}</Text>
            </View>}
        </View>}
        {(!!corners.bottomLeft || !!corners.bottomRight) && <View pointerEvents="none" style={{ ...row, bottom: look.chipInset }} className="absolute flex-row items-end justify-between">
            {corners.bottomLeft ? <View style={{ flexShrink: 1, minWidth: 0, gap: 4 }} className="flex-row items-center">
                {!!badge && <View style={[{ height, borderRadius: height / 2, flexShrink: 1, minWidth: 0 }, bottomChip]} className={cn("flex-row items-center gap-1 bg-sm-accent", pad)}>
                    {!!BadgeIcon && <BadgeIcon size={compact ? 10 : 12} color={ink} />}
                    <Text numberOfLines={1} textBreakStrategy="simple" className={cn("shrink font-bold", compact ? "text-[10px] leading-[12px]" : "text-[11px] leading-[14px]")} style={{ ...TABULAR, color: ink }}>{badge}</Text>
                </View>}
                {!!tag && <View style={[{ ...chip, flexShrink: 0 }, bottomChip]} className={cn("justify-center", pad)}><TabLabel text={tag} small={smallTag} compact={compact} /></View>}
            </View> : <View />}
            {!!corners.bottomRight && <View style={{ ...chip, flexShrink: 0 }} className={cn("flex-row items-center gap-1", compact ? "px-[5px]" : "px-[7px]")}>
                <Text className={cn("font-bold text-white", compact ? "text-[9px]" : "text-[10px]")}>SUB</Text>
                {dub && <View className="h-2.5 w-px" style={{ backgroundColor: "rgba(255,255,255,0.4)" }} />}
                {dub && <Text className={cn("font-bold text-white", compact ? "text-[9px]" : "text-[10px]")}>DUB</Text>}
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

/** `.ps-section`: heading with a quiet count, one text action on the right, a note under it. */
export function PhoneSection({ title, count, action, note, titleClassName, children, className }: {
    title: string
    count?: number | string
    action?: React.ReactNode
    note?: string
    titleClassName?: string
    children?: React.ReactNode
    className?: string
}) {
    return (
        <View className={cn("gap-3", className)}>
            {/* CSS centres the one wrapped line in the min-height (align-content: normal); Yoga would put it at the top */}
            <View className="min-h-9 flex-row flex-wrap items-center justify-between gap-x-3" style={{ alignContent: "center" }}>
                <SectionTitle className={cn("min-w-0 shrink", titleClassName)}>
                    {title}
                    {count != null && count !== "" && <Text className="text-sm font-medium text-sm-text-subtle" style={{ fontVariant: ["tabular-nums"] }}>{"  "}{count}</Text>}
                </SectionTitle>
                {!!action && <View className="-mr-2 ml-auto">{action}</View>}
            </View>
            {!!note && <Text className="-mt-1.5 text-[13px] leading-[19.5px] text-sm-text-muted">{note}</Text>}
            {children}
        </View>
    )
}

/** `.ps-chips`: one row of pills that scrolls sideways; the chosen chip scrolls into sight when it changes. */
export function ChipRow({ label, chips, selected, onSelect, multiple, fill, links, bleed = true, wrap }: {
    label: string
    /** `count` shows quietly after the label (`.ps-tabs` with counts: My lists' status pills); `icon`/`trailing` sit around
     *  the label, `hint` is its spoken label, `inert` a fact chip that does nothing (with `links`) */
    chips: { value: string, label: string, count?: number, icon?: React.ReactNode, trailing?: React.ReactNode, hint?: string, inert?: boolean }[]
    selected: string[]
    onSelect: (value: string) => void
    /** several chosen (toggles with a check mark) instead of one (a radio group) */
    multiple?: boolean
    /** part "lists" New: the chosen chip is the chosen segment's neutral plate (R7b, Kritik 6: one "chosen" look in New,
     *  the accent only on its check); with glass on the neutral glass capsule already does it */
    fill?: boolean
    /** r10c: the chips are links and facts (the New anime head), not a choice: buttons without a chosen state */
    links?: boolean
    /** the row runs 16dp past its column to the edge (the page's padding); off where the column itself clips (r12: the wide
     *  tablet's left column), so the soft edge sits inside it */
    bleed?: boolean
    /** R18 (V12): the chips wrap into lines instead of scrolling (the wide tablet's column, where a scrolling row cut a chip) */
    wrap?: boolean
}) {
    const colors = useThemeColors()
    const scroll = React.useRef<ScrollViewInstance>(null)
    // glass (package 4c): idle chips tinted small parts, the chosen one the accent capsule
    const glass = useGlassParts()
    const places = React.useRef(new Map<string, { x: number, width: number }>())
    const [rowWidth, setRowWidth] = React.useState(0)
    const [contentWidth, setContentWidth] = React.useState(0)
    const offset = React.useRef(0)
    // #19: a 24dp fade at an edge where more chips wait, so no chip ends in a hard cut (set only when it changes)
    const [edges, setEdges] = React.useState({ start: false, end: false })
    const updateEdges = React.useCallback((x: number, row: number, content: number) => {
        const next = { start: x > 2, end: content - row - x > 2 }
        setEdges(prev => prev.start === next.start && prev.end === next.end ? prev : next)
    }, [])
    React.useEffect(() => updateEdges(offset.current, rowWidth, contentWidth), [rowWidth, contentWidth, updateEdges])
    const first = selected[0]
    // The chosen chip rolls into the middle of the row (#19), also when a type switch or a link changes it.
    React.useEffect(() => {
        const place = first ? places.current.get(first) : undefined
        if (!place || !rowWidth || !contentWidth) return
        const x = Math.max(0, Math.min(contentWidth - rowWidth, place.x + place.width / 2 - rowWidth / 2))
        if (Math.abs(x - offset.current) > 1) scroll.current?.scrollTo({ x, animated: true })
    }, [first, rowWidth, contentWidth])
    // #19: the fade's clear end is the ground itself at alpha 0 (a "#rrggbb00" suffix breaks on rgb()/short hex grounds)
    const ground = colors.background
    const clear = clearOf(ground)
    const items = chips.map(chip => {
        const chosen = !links && selected.includes(chip.value)
        const plate = !!fill && chosen && !glass
        return (
            <Pressable
                key={chip.value}
                onLayout={event => places.current.set(chip.value, { x: event.nativeEvent.layout.x, width: event.nativeEvent.layout.width })}
                accessibilityRole={links ? (chip.inert ? "text" : "button") : multiple ? "togglebutton" : "radio"}
                accessibilityState={links ? undefined : multiple ? { checked: chosen } : { selected: chosen, checked: chosen }}
                accessibilityLabel={chip.hint ?? (chip.count === undefined ? chip.label : `${chip.label}, ${chip.count}`)}
                disabled={links && chip.inert}
                onPress={() => onSelect(chip.value)}
                className={cn("min-h-12 flex-row items-center gap-1.5 rounded-full px-4",
                    plate ? "border border-sm-segment-line bg-sm-segment shadow-segment active:bg-sm-surface-control" : partClass(!!glass, chosen ? "chipChosen" : "chipIdle"))}
                style={glass ? chosen ? glass.capsule : links ? glass.fact : glass.small : undefined}
            >
                {multiple && chosen && <Check size={16} color={glass ? glass.capsuleLabel : colors.smAccent} strokeWidth={2.5} />}
                {chip.icon}
                <Text className={cn("text-sm", plate ? "font-semibold text-sm-text" : chosen ? "font-semibold text-sm-accent" : "font-medium text-sm-text-muted")}
                    style={glass ? { color: chosen ? glass.capsuleLabel : glass.labelMuted } : undefined}>{chip.label}</Text>
                {chip.count !== undefined && <Text className={cn("text-sm", plate ? "font-semibold text-sm-text" : chosen ? "font-semibold text-sm-accent" : "text-sm-text-subtle")}
                    style={[{ fontVariant: ["tabular-nums"] }, glass ? { color: chosen ? glass.capsuleLabel : glass.labelMuted } : null]}>{chip.count}</Text>}
                {chip.trailing}
            </Pressable>
        )
    })
    if (wrap) return <View accessibilityLabel={label} accessibilityRole={multiple || links ? undefined : "radiogroup"} className="flex-row flex-wrap gap-2">{items}</View>
    return (
        <View>
        <ScrollView
            ref={scroll}
            horizontal
            showsHorizontalScrollIndicator={false}
            onLayout={event => setRowWidth(event.nativeEvent.layout.width)}
            onContentSizeChange={width => setContentWidth(width)}
            onScroll={event => {
                offset.current = event.nativeEvent.contentOffset.x
                updateEdges(offset.current, event.nativeEvent.layoutMeasurement.width, event.nativeEvent.contentSize.width)
            }}
            scrollEventThrottle={64}
            accessibilityLabel={label}
            accessibilityRole={multiple || links ? undefined : "radiogroup"}
            // room above and below for the chosen capsule's glow, which the row would otherwise clip into a box (#19)
            className={cn("-my-2 grow-0", bleed && "-mx-4")}
            contentContainerClassName={cn("gap-2 py-2", bleed && "px-4")}
            // r12 (#19): the link row lies on the hero image, where a ground-coloured fade would smear; there the chips themselves
            // fade out (Android's own fading edge: a small layer per edge, none per chip), only at an edge where more chips wait
            fadingEdgeLength={links ? { start: edges.start ? 32 : 0, end: edges.end ? 32 : 0 } : undefined}
        >
            {items}
        </ScrollView>
        {!links && edges.start && <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: -16, width: 32, experimental_backgroundImage: `linear-gradient(90deg, ${ground}, ${clear})` }} />}
        {!links && edges.end && <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, right: -16, width: 32, experimental_backgroundImage: `linear-gradient(270deg, ${ground}, ${clear})` }} />}
        </View>
    )
}

/** A colour at alpha 0 ("#rgb", "#rrggbb", "#rrggbbaa", "rgb()" or "rgba()"), for a fade into the ground */
export function clearOf(color: string): string {
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(color)?.[1]
    if (hex) {
        const full = hex.length === 3 ? hex.split("").map(c => c + c).join("") : hex.slice(0, 6)
        return `#${full}00`
    }
    const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(color)
    return rgb ? `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, 0)` : "transparent"
}

/** `.ps-empty`: centred, on the raised surface; title, why, and the ways on as buttons under it. */
export function PhoneEmpty({ title, text, children }: { title: string, text?: string, children?: React.ReactNode }) {
    const { isTablet, window } = useTabletLayout()
    // V18: on the tablet the empty state takes the page's middle (emptyStateHeight) in larger type; the phone keeps its card
    if (isTablet) {
        return (
            <View className="items-center justify-center gap-2 rounded-surface bg-sm-surface-raised px-8 py-10" style={{ minHeight: emptyStateHeight(window.height) }}>
                <Text className="text-center text-[20px] font-semibold leading-[26px]">{title}</Text>
                {!!text && <Text className="max-w-[480px] text-center text-[16px] leading-[24px] text-sm-text-muted">{text}</Text>}
                {!!children && <View className="mt-3 flex-row flex-wrap justify-center gap-2">{children}</View>}
            </View>
        )
    }
    return (
        <View className="items-center gap-1.5 rounded-surface bg-sm-surface-raised px-4 py-6">
            <Text className="text-center text-[15px] font-semibold">{title}</Text>
            {!!text && <Text className="max-w-[352px] text-center text-[13px] leading-[19.5px] text-sm-text-muted">{text}</Text>}
            {!!children && <View className="mt-2 flex-row flex-wrap justify-center gap-2">{children}</View>}
        </View>
    )
}

/** `.ps-bone[data-kind="feature"]`: the spotlight while it loads. */
export function FeatureBones({ label }: { label: string }) {
    const { isTablet, window } = useTabletLayout()
    if (isTablet) return <View accessibilityRole="progressbar" accessibilityLabel={label} className="h-[216px] rounded-surface bg-sm-surface-raised" />
    // phone: the spotlight's two-across cards (featureCardWidth), picture and two text lines, so nothing jumps when it arrives
    const width = featureCardWidth(window.width, false)
    return (
        <View accessibilityRole="progressbar" accessibilityLabel={label} className="-mx-4 flex-row overflow-hidden px-4" style={{ gap: featureGap(false) }}>
            {Array.from({ length: 3 }, (_, i) => (
                <View key={i} style={{ width }} className="gap-2">
                    <View className="aspect-video w-full rounded-surface-sm bg-sm-surface-raised" />
                    <View className="h-3.5 w-4/5 rounded-full bg-sm-surface-raised" />
                    <View className="h-3 w-1/2 rounded-full bg-sm-surface-raised" />
                </View>
            ))}
        </View>
    )
}

/** A row of cover bones (`.ps-loading .ps-row`). */
export function CoverRowBones({ label }: { label: string }) {
    const { width, onLayout } = useRowFit(useRowCoverWidth())
    return (
        <View onLayout={onLayout} accessibilityRole="progressbar" accessibilityLabel={label} className="-mx-4 flex-row gap-4 overflow-hidden px-4">
            {Array.from({ length: 4 }, (_, i) => <View key={i} style={{ width, aspectRatio: 2 / 3 }} className="rounded-surface-sm bg-sm-surface-raised" />)}
        </View>
    )
}

/** Six cover bones in the grid's columns (`.ps-loading .ps-grid`). */
export function GridBones({ label, contentWidth }: { label: string, contentWidth: number }) {
    const grid = useGridColumns(contentWidth)
    return (
        <View accessibilityRole="progressbar" accessibilityLabel={label} style={{ columnGap: grid.gap, rowGap: grid.rowGap }} className="flex-row flex-wrap">
            {Array.from({ length: 6 }, (_, i) => <View key={i} style={{ width: grid.width, aspectRatio: 2 / 3 }} className="rounded-surface-sm bg-sm-surface-raised" />)}
        </View>
    )
}
