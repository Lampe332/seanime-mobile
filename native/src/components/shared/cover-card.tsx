import { CardMenu, type CardMenuAnchor, type CardMenuItem } from "@/components/shared/card-menu"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { getImageUrl } from "@/lib/server/assets"
import { posterImageOf } from "@/lib/helpers/media-images"
import { useThemeColors } from "@/lib/theme/appearance"
import { cardTextRoom } from "@/components/shared/card-look"
import { GlassTile, useOnTile } from "@/components/shared/glass-tile"
import { tileInner } from "@/components/shared/glass-tile-metrics"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { useMediaPreviewModal } from "@/features/media/media-preview-phone"
import { compactCardLine, coverTagKind, mediaEntryHref, ownScoreLine, progressLine, progressOffCover } from "@/features/media/logic/media-card"
import { getAnimeLibraryEntryAtom } from "@/state/anime-library-collection.atoms"
import { usePlaylistMenuItem } from "@/features/playlists/logic/playlist-menu-item"
import { usePluginCardMenuItems } from "@/features/plugin/plugin-actions"
import { useCardListItems } from "@/features/media/logic/use-card-list-items"
import type { CardListState } from "@/features/media/logic/card-list-actions"
import { useAtomValue } from "jotai"
import { compactCard, listMetaFor } from "@/components/shared/cover-layout"
import { Image } from "expo-image"
import Eye from "lucide-react-native/icons/eye"
import Star from "lucide-react-native/icons/star"
import type { BadgeMedia } from "@/features/media/logic/cover-badges"
import React from "react"
import { Pressable, useWindowDimensions, View } from "react-native"
import Animated from "react-native-reanimated"
import { useCoverFlightSource } from "@/components/shared/cover-flight"
import { useImageFade } from "@/components/ui/core/image-fade"
import { usePressScale } from "@/components/ui/core/press"
import { SCALE } from "@/lib/theme/motion"
import { isTvmazeId } from "@/core/tvmaze/tvmaze"
import { CoverBadges, CoverProgressLine, type Media, useCardLook, useCoverDub } from "@/components/shared/cover-badges"
import { breakableTitle, TABULAR, YearEndText } from "@/components/shared/cover-text"

type CoverCardProps = {
    media: Media
    type: "anime" | "manga"
    width: number
    blurAdult: boolean
    progress?: { value: number, total: number }
    /** accent mark top right: new episodes, in the library, the user's score */
    badge?: string
    /** plain mark bottom left: progress (in the line under the title on a compact card, or where the badge takes its room), episode, airing / upcoming */
    tag?: string
    meta?: React.ReactNode
    metaTone?: "accent"
    /** the card's accessible name when the parts alone would be unclear */
    label?: string
    /** the badge is news and goes before the progress where room is short (default); false for the unwatched count (coverFit) */
    badgeFirst?: boolean
    /** the user's own score ("8.5"), at the end of the line under the cover; the cover's own score is the audience's */
    ownScore?: string
    /** a mark in front of the line (Search: the library icon) */
    metaIcon?: React.ReactNode
    /** the library mark top left (My lists: titles with local files, the desktop card's library badge) */
    inLibrary?: boolean
    /** long-press items after Preview (My lists: Continue) */
    menuItems?: CardMenuItem[]
    /**
     * The title is on the user's AniList list (My lists: every card). "Add to playlist" then only needs a streaming source,
     * (`canStream || library`); else the library entry decides.
     */
    onList?: boolean
    /** My lists: the card's list entry, for "+1" and "Continue reading" without asking the collections (use-card-list-items.ts) */
    listEntry?: CardListState
    /** My lists: "Edit" in the long-press menu; the screen opens the list entry's sheet */
    onEdit?: () => void
    /** My lists' series groups: the number of parts, drawn as the edges of the covers stacked behind this one */
    stack?: number
    /** My lists' series groups: the parts by start date, for the seasons tab top right ("S1-3") */
    group?: readonly BadgeMedia[]
    /** A tap does this instead of opening the title's page (My lists: a series group opens its parts) */
    onOpen?: () => void
    /** the title keeps room for two lines in Classic too (My lists' grid: the cards of a row end level) */
    reserveTitle?: boolean
}

export const PhoneCoverCard = React.memo(function PhoneCoverCard({ media, type, width: outerWidth, blurAdult, progress, badge, badgeFirst = true, ownScore, tag, meta, metaTone, label, metaIcon, inLibrary, menuItems, onList, listEntry, onEdit, stack = 0, group, onOpen, reserveTitle }: CoverCardProps) {
    const t = useTr()
    // New brings its own tile unless the screen set one (Discover, Downloads New); the card inside is the tile's inner width
    const look = useCardLook()
    const onTile = useOnTile()
    const tiled = look.tile && !onTile
    const width = tiled ? tileInner(outerWidth) : outerWidth
    const coverRadius = look.coverRadius(width)
    const [menuAt, setMenuAt] = React.useState<CardMenuAnchor | null>(null)
    const closeMenu = React.useCallback(() => setMenuAt(null), [])
    const title = media.title?.userPreferred || media.title?.romaji || media.title?.english || ""
    const veiled = blurAdult && !!media.isAdult
    const shownProgress = !!progress && progress.total > 0 && progress.value > 0
    const accent = useThemeColors().smAccent
    const fontScale = useWindowDimensions().fontScale
    // a phone's small cards (four across): lower tabs, a smaller title and the progress under it, the tablet as before
    const compact = compactCard(width, useTabletLayout().isTablet)
    // the own score ends the line; a mark in front of it (Search) takes 16dp
    const lineRoom = width - (metaIcon ? 16 : 0)
    const metaText = meta == null ? "" : typeof meta !== "string" ? null
        : metaTone === "accent" ? listMetaFor(meta, lineRoom - (ownScore ? 28 : 0), fontScale) : meta
    // a title of TVmaze (negative id) has no AniList list, library or preview: a tap opens it, nothing more
    const foreign = isTvmazeId(media.id)
    // a wider card's progress moves there too when new episodes leave it no room on the cover ("1176 new" before "4/1180")
    const dub = useCoverDub(media, type === "anime" && !foreign)
    const lineProgress = metaText !== null && !!tag && coverTagKind(tag) === "progress"
        && (compact || progressOffCover({ width, chips: look.chips, inset: look.chips ? look.chipInset : 0, fontScale, badge, badgeFirst, tag, dub })) ? tag : null
    const line = metaText === null ? { meta, score: ownScore } : compact ? compactCardLine(metaText, lineProgress, ownScore ?? null, lineRoom, fontScale)
        : lineProgress ? progressLine(metaText, lineProgress, ownScore ?? null, lineRoom, fontScale) : ownScoreLine(metaText, ownScore ?? null, lineRoom, fontScale)
    const metaColor = metaTone === "accent" && !lineProgress ? "font-semibold text-sm-accent" : "text-sm-text-subtle"
    const hasMeta = (line.meta != null && line.meta !== "") || !!line.score
    // the cover gives way under the finger and flies into the page it opens (cover-flight.tsx); a blurred one does not fly
    const coverUri = getImageUrl(posterImageOf(media.coverImage))
    const { coverRef, onLoad: onCoverLoad, hidden: coverHidden, open: openEntry } = useCoverFlightSource(media.id, veiled ? "" : coverUri, getImageUrl(media.coverImage?.extraLarge || media.coverImage?.large || ""))
    const room = cardTextRoom(look, compact, { reserveTitle })
    const press = usePressScale(SCALE.pressCard)
    const fade = useImageFade()

    const card = (
        <Animated.View style={[{ width }, press.animatedStyle]}>
        <Pressable
            accessibilityRole={onOpen ? "button" : "link"}
            accessibilityLabel={label ?? [title, typeof meta === "string" ? meta : "", ownScore ? t(`Your score ${ownScore}`, `Deine Bewertung ${ownScore}`) : ""].filter(Boolean).join(", ")}
            accessibilityHint={foreign ? undefined : t("Long press for more", "Lange drücken für mehr")}
            onPress={() => onOpen ? onOpen() : openEntry(mediaEntryHref(type, media.id))}
            onPressIn={press.pressIn}
            onPressOut={press.pressOut}
            onLongPress={foreign ? undefined : event => setMenuAt({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY })}
            delayLongPress={500}
            className="gap-1"
        >
            {!foreign && !!menuAt && <CoverCardMenu anchor={menuAt} title={title} onClose={closeMenu} media={media} type={type}
                menuItems={menuItems} onList={onList} listEntry={listEntry} onEdit={onEdit} openEntry={openEntry} />}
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
                <CoverBadges media={media} type={type} badge={badge} badgeFirst={badgeFirst} tag={lineProgress ? undefined : tag} inLibrary={inLibrary} foreign={foreign}
                    compact={compact} width={width} group={stack > 1 ? group : undefined} />
                {/* the progress under the cover: on the picture it ran under the corner tabs */}
                {shownProgress && <CoverProgressLine percent={(100 * progress!.value) / progress!.total} />}
            </View>
            {/* A fixed text room (two title lines and the date line), the date right under the title */}
            <View className="gap-1" style={room.box ? { minHeight: room.box } : undefined}>
            <Text numberOfLines={2} textBreakStrategy="simple" className={cn("font-medium", compact ? "text-[12px] leading-[16px]" : "text-[13px] leading-[18px]")}>{breakableTitle(title)}</Text>
            {hasMeta && (
                <View className="flex-row items-center">
                    {metaIcon}
                    {typeof line.meta === "string"
                        ? <YearEndText text={line.meta} fits={!line.score && lineRoom > line.meta.length * 9 * fontScale} className={cn("text-xs", metaColor)} style={TABULAR} />
                        : <Text numberOfLines={1} textBreakStrategy="simple" className={cn("shrink text-xs", metaColor)}
                            style={TABULAR}>{line.meta}</Text>}
                    {!!line.score && <View className="ml-auto flex-row items-center gap-0.5 pl-1">
                        <Star size={11} color={accent} fill={accent} />
                        <Text className="text-xs font-bold text-sm-accent" style={TABULAR}>{line.score}</Text>
                    </View>}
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
function CoverCardMenu({ anchor, title, onClose, media, type, menuItems, onList, listEntry, onEdit, openEntry }: {
    anchor: CardMenuAnchor
    title: string
    onClose: () => void
    media: Media
    type: "anime" | "manga"
    menuItems?: CardMenuItem[]
    onList?: boolean
    listEntry?: CardListState
    onEdit?: () => void
    openEntry: (href: string) => void
}) {
    const t = useTr()
    const { setPreviewModalMediaId } = useMediaPreviewModal()
    // "Add to playlist" on the library's terms (search-phone.tsx): the anime's library entry decides
    const libraryEntry = useAtomValue(getAnimeLibraryEntryAtom(media.id))
    const playlistItem = usePlaylistMenuItem(media.id, type, { local: !!libraryEntry?.libraryData || !!libraryEntry?.nakamaLibraryData, onList: onList ?? !!libraryEntry?.listData })
    const pluginItems = usePluginCardMenuItems(type, media)
    // "Add to list" / "On your list", "+1", My lists' "Continue reading" and "Edit" (card-list-actions.ts)
    const listItems = useCardListItems(media, type, openEntry, listEntry, onEdit)
    return <CardMenu anchor={anchor} title={title} onClose={onClose}
        items={[{ id: "preview", label: t("Preview", "Vorschau"), icon: Eye, onPress: () => setPreviewModalMediaId(media.id, type) },
            ...(menuItems ?? []), ...listItems, ...(playlistItem ? [playlistItem] : []), ...pluginItems]} />
}
