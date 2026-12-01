import type { AL_BaseAnime, AL_BaseManga } from "@/api/generated/types"
import { CardMenu, type CardMenuAnchor, type CardMenuItem } from "@/components/shared/card-menu"
import { cn } from "@/components/ui/core/styling"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { type Translate, useTr } from "@/lib/app-language"
import { getImageUrl } from "@/lib/server/assets"
import { posterImageOf } from "@/lib/helpers/media-images"
import { colors } from "@/lib/theme/tokens"
import { useThemeColors } from "@/lib/theme/appearance"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { useMediaPreviewModal } from "@/main/_features/media/_containers/media-preview-phone"
import { mediaEntryHref } from "@/main/_features/media/_lib/media-card"
import { seasonYearLabel as mediaSeasonYearLabel } from "@/main/_features/media/_lib/media-labels"
import { getAnimeLibraryEntryAtom } from "@/main/_atoms/anime-library-collection.atoms"
import { usePlaylistMenuItem } from "@/main/_features/playlists/_components/playlist-menu-item"
import { usePluginCardMenuItems } from "@/main/_features/plugin/plugin-actions"
import { useCardListItems } from "@/main/_features/media/_containers/use-card-list-items"
import type { CardListState } from "@/main/_features/media/_lib/card-list-actions"
import { useAtomValue } from "jotai"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { cardSizeFactor, gridLayout, rowCoverWidth } from "@/components/shared/cover-layout"
import { cardSizeAtom } from "@/lib/card-size-setting"
import { useRowFit } from "@/main/_features/media/_components/media-card-row"
import { useNetInfo } from "@react-native-community/netinfo"
import { Image } from "expo-image"
import Check from "lucide-react-native/icons/check"
import Eye from "lucide-react-native/icons/eye"
import Library from "lucide-react-native/icons/library"
import Star from "lucide-react-native/icons/star"
import { coverScore, coverSeason, useEnglishDub } from "@/main/_features/media/_lib/cover-badges"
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
}

/**
 * A tap opens the anime page (`/entry?id=`) or the manga page (`/manga/entry?id=`), a long press the card menu with
 * Preview, the caller's items and, for anime of the library, "Add to playlist" (2.14), as Home's cards.
 */
export const PhoneCoverCard = React.memo(function PhoneCoverCard({ media, type, width, blurAdult, progress, badge, tag, meta, metaTone, label, metaIcon, inLibrary, menuItems, onList, listEntry }: CoverCardProps) {
    const t = useTr()
    const [menuAt, setMenuAt] = React.useState<CardMenuAnchor | null>(null)
    const closeMenu = React.useCallback(() => setMenuAt(null), [])
    const title = media.title?.userPreferred || media.title?.romaji || media.title?.english || ""
    const veiled = blurAdult && !!media.isAdult
    const shownProgress = !!progress && progress.total > 0 && progress.value > 0
    const hasMeta = meta != null && meta !== ""
    // the cover gives way under the finger and flies into the page it opens (cover-flight.tsx); a blurred one does not fly
    const coverUri = getImageUrl(posterImageOf(media.coverImage))
    const { coverRef, onLoad: onCoverLoad, hidden: coverHidden, open: openEntry } = useCoverFlightSource(media.id, veiled ? "" : coverUri, getImageUrl(media.coverImage?.extraLarge || media.coverImage?.large || ""))
    const press = usePressScale(SCALE.pressCard)
    const fade = useImageFade()
    // a title of TVmaze (negative id) has no AniList list, library or preview: a tap opens it, nothing more
    const foreign = isTvmazeId(media.id)

    return (
        <Animated.View style={[{ width }, press.animatedStyle]}>
        <Pressable
            accessibilityRole="link"
            accessibilityLabel={label ?? [title, typeof meta === "string" ? meta : ""].filter(Boolean).join(", ")}
            accessibilityHint={foreign ? undefined : t("Long press for more", "Lange drücken für mehr")}
            onPress={() => openEntry(mediaEntryHref(type, media.id))}
            onPressIn={press.pressIn}
            onPressOut={press.pressOut}
            onLongPress={foreign ? undefined : event => setMenuAt({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY })}
            delayLongPress={500}
            className="gap-1"
        >
            {!foreign && !!menuAt && <CoverCardMenu anchor={menuAt} title={title} onClose={closeMenu} media={media} type={type}
                menuItems={menuItems} onList={onList} listEntry={listEntry} openEntry={openEntry} />}
            {/* only the progress line needs the clip; the picture and the veil carry the radius themselves */}
            <View ref={coverRef} collapsable={false} className={cn("mb-1 aspect-[2/3] w-full rounded-surface-sm bg-sm-surface-control", shownProgress && "overflow-hidden")}>
                <Image
                    source={coverUri}
                    recyclingKey={String(media.id)}
                    cachePolicy="memory-disk"
                    contentFit="cover"
                    transition={fade}
                    onLoad={onCoverLoad}
                    blurRadius={veiled ? 24 : 0}
                    style={{ position: "absolute", inset: 0, borderRadius: COVER_RADIUS, opacity: coverHidden ? 0 : veiled ? 0.8 : 1 }}
                    accessibilityIgnoresInvertColors
                />
                {!(media.coverImage?.large || media.coverImage?.extraLarge) && <View className="absolute inset-0 items-center justify-center">
                    <Text accessibilityLabel={t("No cover", "Kein Cover")} className="text-sm-text-subtle">◇</Text>
                </View>}
                {veiled && <View pointerEvents="none" className="absolute inset-0 rounded-surface-sm bg-black/30" />}
                {shownProgress && (
                    <View className="absolute left-0 right-0 top-0 h-[3px] bg-black/55">
                        <View style={{ width: `${Math.min(100, (100 * progress!.value) / progress!.total)}%` }} className="h-full bg-sm-accent-strong" />
                    </View>
                )}
                <CoverBadges media={media} type={type} badge={badge} tag={tag} foreign={foreign} />
                {inLibrary && (
                    <View style={{ top: media.meanScore ? 30 : 6 }} className="absolute left-1.5 h-6 w-6 items-center justify-center rounded-full bg-[rgba(12,12,14,0.82)]">
                        <Library size={14} color={colors.smText} strokeWidth={2.5} />
                    </View>
                )}
            </View>
            <Text numberOfLines={2} textBreakStrategy="simple" className="text-[13px] font-medium leading-[18px]">{breakableTitle(title)}</Text>
            {hasMeta && (
                <View className="flex-row items-center">
                    {metaIcon}
                    {typeof meta === "string"
                        ? <YearEndText text={meta} className={cn("text-xs", metaTone === "accent" ? "font-semibold text-sm-accent" : "text-sm-text-subtle")} style={TABULAR} />
                        : <Text numberOfLines={1} textBreakStrategy="simple" className={cn("shrink text-xs", metaTone === "accent" ? "font-semibold text-sm-accent" : "text-sm-text-subtle")}
                            style={TABULAR}>{meta}</Text>}
                </View>
            )}
        </Pressable>
        </Animated.View>
    )
})

/** `rounded-surface-sm` (0.75rem) in dp, for the cover picture that rounds itself instead of a clipping frame */
const COVER_RADIUS = 12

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
const TAB_GROUND = "rgba(12,12,14,0.86)"
/** the score and season tabs let the cover show through a little (4.5.1, Nick) */
const TAB_GLASS = "rgba(12,12,14,0.58)"

/**
 * The cover's marks (4.5.1, Nick): tabs that grow out of the cover's edges, not floating pills. Top left the AniList score
 * as 0–10; top right the season ("S4") the title names; lower right SUB (and DUB where a dub is known: the counts seen on
 * the anime's page, else MAL-Dubs' English list). The card's own mark (a caller's badge) floats under the season.
 */
export function CoverBadges({ media, type, badge, tag, leftInset = 0, bottomInset = 0, foreign = false }: {
    media: Media
    type: "anime" | "manga"
    /** the card's own mark (a caller's badge), under the season tab */
    badge?: string
    /** the plain mark of the lower left corner ("Releasing", the progress, an episode), in one row with SUB/DUB */
    tag?: string
    /** a corner mark the card keeps top left (MediaEntryCard's library tab): the score tab sits beside it */
    leftInset?: number
    /** a tab the card keeps in its lower right corner (the user's score): SUB/DUB sits on top of it */
    bottomInset?: number
    foreign?: boolean
}) {
    const t = useTr()
    // "Hide audience score" (Settings › App › Content) hides the score tab too
    const hideScore = !!useServerStatus()?.settings?.anilist?.hideAudienceScore
    const score = hideScore ? null : coverScore(media.meanScore, t("en", "de") === "de")
    const anime = type === "anime" && !foreign
    const season = anime ? coverSeason([media.title?.english, media.title?.romaji, media.title?.userPreferred]) : null
    const counts = useAtomValue(__onlinestream_subDubCountsAtom)
    const englishDub = useEnglishDub(anime ? media.idMal : null)
    const dub = anime && ((counts[String(media.id)]?.dub ?? 0) > 0 || englishDub)
    return <>
        {!!score && <View pointerEvents="none" accessibilityLabel={t(`Score ${score}`, `Bewertung ${score}`)}
            style={{ left: leftInset, backgroundColor: TAB_GLASS, borderTopLeftRadius: leftInset ? 0 : TAB_OUTER, borderBottomRightRadius: TAB_INNER }}
            className="absolute top-0 h-[24px] flex-row items-center gap-1 pl-[8px] pr-[9px]">
            <Star size={11} color="#f5c518" fill="#f5c518" />
            <Text className="text-[11px] font-bold leading-[14px] text-white" style={TABULAR}>{score}</Text>
        </View>}
        {!!season && <View pointerEvents="none" style={{ backgroundColor: TAB_GLASS, borderTopRightRadius: TAB_OUTER, borderBottomLeftRadius: TAB_INNER }}
            className="absolute right-0 top-0 h-[24px] justify-center pl-[9px] pr-[8px]">
            <Text className="text-[11px] font-bold leading-[14px] text-white" style={TABULAR}>S{season}</Text>
        </View>}
        {!!badge && <View pointerEvents="none" style={{ top: season ? 30 : 6, maxWidth: "70%" }} className="absolute right-1.5 rounded-full bg-[rgba(12,12,14,0.82)] px-[7px] py-[3px]">
            <Text numberOfLines={1} textBreakStrategy="simple" className="text-[11px] font-semibold leading-[14px] text-sm-accent" style={TABULAR}>{badge}</Text>
        </View>}
        {/* the lower edge as one row: the plain mark (Releasing, progress) out of the left corner, SUB/DUB out of the right one;
            the mark gives way (shrinks, ends in …) so the two never overlap on a narrow card (4.5.1, Nick) */}
        {(anime || !!tag) && <View pointerEvents="none" style={{ bottom: bottomInset }} className="absolute left-0 right-0 h-[22px] flex-row items-end justify-between">
            {tag ? <View style={{ flexShrink: 1, minWidth: 0, marginRight: 3, backgroundColor: TAB_GROUND, borderBottomLeftRadius: bottomInset ? 0 : TAB_OUTER,
                borderTopRightRadius: TAB_INNER, borderBottomRightRadius: bottomInset ? TAB_INNER : 0 }}
                className="h-[22px] justify-center pl-[8px] pr-[9px]">
                <Text numberOfLines={1} textBreakStrategy="simple" className="text-[11px] font-semibold leading-[14px] text-sm-text" style={TABULAR}>{tag}</Text>
            </View> : <View />}
            {anime && <View style={{ flexShrink: 0, borderTopLeftRadius: TAB_INNER, borderBottomLeftRadius: bottomInset ? TAB_INNER : 0,
                borderBottomRightRadius: bottomInset ? 0 : TAB_OUTER }}
                className="h-[22px] flex-row overflow-hidden">
                <View className="justify-center pl-[8px] pr-[6px]" style={{ backgroundColor: "#4f6bed" }}>
                    <Text className="text-[10px] font-bold tracking-[0.4px] text-white">SUB</Text>
                </View>
                {dub && <View className="justify-center pl-[6px] pr-[8px]" style={{ backgroundColor: "#8b55e0" }}>
                    <Text className="text-[10px] font-bold tracking-[0.4px] text-white">DUB</Text>
                </View>}
            </View>}
        </View>}
    </>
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
export function ChipRow({ label, chips, selected, onSelect, multiple }: {
    label: string
    /** `count` shows quietly after the label (`.ps-tabs` with counts: My lists' status pills) */
    chips: { value: string, label: string, count?: number }[]
    selected: string[]
    onSelect: (value: string) => void
    /** several chosen (toggles with a check mark) instead of one (a radio group) */
    multiple?: boolean
}) {
    const colors = useThemeColors()
    const scroll = React.useRef<ScrollViewInstance>(null)
    const places = React.useRef(new Map<string, { x: number, width: number }>())
    const [rowWidth, setRowWidth] = React.useState(0)
    const offset = React.useRef(0)
    const first = selected[0]
    // The chosen chip stays in sight, also when a type switch or a link changes it (the row keeps its place otherwise).
    React.useEffect(() => {
        const place = first ? places.current.get(first) : undefined
        if (!place || !rowWidth) return
        const left = place.x - 16, right = place.x + place.width + 16 - rowWidth
        if (left < offset.current) scroll.current?.scrollTo({ x: Math.max(0, left), animated: true })
        else if (right > offset.current) scroll.current?.scrollTo({ x: right, animated: true })
    }, [first, rowWidth])
    return (
        <ScrollView
            ref={scroll}
            horizontal
            showsHorizontalScrollIndicator={false}
            onLayout={event => setRowWidth(event.nativeEvent.layout.width)}
            onScroll={event => { offset.current = event.nativeEvent.contentOffset.x }}
            scrollEventThrottle={64}
            accessibilityLabel={label}
            accessibilityRole={multiple ? undefined : "radiogroup"}
            className="-mx-4 grow-0"
            contentContainerClassName="gap-2 px-4"
        >
            {chips.map(chip => {
                const chosen = selected.includes(chip.value)
                return (
                    <Pressable
                        key={chip.value}
                        onLayout={event => places.current.set(chip.value, { x: event.nativeEvent.layout.x, width: event.nativeEvent.layout.width })}
                        accessibilityRole={multiple ? "togglebutton" : "radio"}
                        accessibilityState={multiple ? { checked: chosen } : { selected: chosen, checked: chosen }}
                        accessibilityLabel={chip.count === undefined ? chip.label : `${chip.label}, ${chip.count}`}
                        onPress={() => onSelect(chip.value)}
                        className={cn("min-h-12 flex-row items-center gap-1.5 rounded-full px-4",
                            chosen ? "bg-sm-accent-soft active:bg-sm-surface-control" : "bg-sm-surface-raised active:bg-sm-surface-control")}
                    >
                        {multiple && chosen && <Check size={16} color={colors.smAccent} strokeWidth={2.5} />}
                        <Text className={cn("text-sm", chosen ? "font-semibold text-sm-accent" : "font-medium text-sm-text-muted")}>{chip.label}</Text>
                        {chip.count !== undefined && <Text className={cn("text-sm", chosen ? "font-semibold text-sm-accent" : "text-sm-text-subtle")}
                            style={{ fontVariant: ["tabular-nums"] }}>{chip.count}</Text>}
                    </Pressable>
                )
            })}
        </ScrollView>
    )
}

/** `.ps-empty`: centred, on the raised surface; title, why, and the ways on as buttons under it. */
export function PhoneEmpty({ title, text, children }: { title: string, text?: string, children?: React.ReactNode }) {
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
    return <View accessibilityRole="progressbar" accessibilityLabel={label} className="h-[216px] rounded-surface bg-sm-surface-raised" />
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
