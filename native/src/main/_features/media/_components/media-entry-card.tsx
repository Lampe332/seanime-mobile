import { useGlassParts } from "@/components/ui/glass/glass-surface"
import type { AL_BaseAnime, AL_BaseManga, Anime_EntryLibraryData, Anime_EntryListData, Anime_NakamaEntryLibraryData, Manga_EntryListData } from "@/api/generated/types"
import { Text } from "@/components/ui/text/text"
import { getImageUrl } from "@/lib/server/assets"
import { useThemeColors } from "@/lib/theme/appearance"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { __mangaLibrary_latestChapterNumbersAtom } from "@/main/manga/_lib/handle-manga-collection"
import { getMangaEntryUnreadState } from "@/main/manga/_lib/manga-unread"
import { Image } from "expo-image"
import { useAtomValue } from "jotai"
import BookOpen from "lucide-react-native/icons/book-open"
import CirclePlay from "lucide-react-native/icons/circle-play"
import Eye from "lucide-react-native/icons/eye"
import FolderOpen from "lucide-react-native/icons/folder-open"
import Star from "lucide-react-native/icons/star"
import { cn } from "@/components/ui/core/styling"
import React from "react"
import { Pressable, useWindowDimensions, View } from "react-native"
import Animated from "react-native-reanimated"
import { CardMenu, type CardMenuAnchor } from "@/components/shared/card-menu"
import { useCoverFlightSource } from "@/components/shared/cover-flight"
import { compactCard } from "@/components/shared/cover-layout"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { cardTextRoom } from "@/components/shared/card-look"
import { breakableTitle, CoverBadges, MEDIA_STATUS_LABELS, useCardLook, YearEndText } from "@/components/shared/phone-cards"
import { GlassTile, useOnTile } from "@/components/shared/glass-tile"
import { tileInner } from "@/components/shared/glass-tile-metrics"
import { useImageFade } from "@/components/ui/core/image-fade"
import { usePressScale } from "@/components/ui/core/press"
import { SCALE } from "@/lib/motion"
import { useTr } from "@/lib/app-language"
import { useMediaPreviewModal } from "@/main/_features/media/_containers/media-preview-phone"
import { useLibraryExplorer } from "@/main/_features/library-explorer/library-explorer.atoms"
import { usePlaylistMenuItem } from "@/main/_features/playlists/_components/playlist-menu-item"
import { usePluginCardMenuItems } from "@/main/_features/plugin/plugin-actions"
import { cardProgressBar, cardProgressLabel, cardProgressTotal, cardSeasonLine, cardUnwatchedCount, compactCardLine, mediaEntryHref, ownScoreLine } from "../_lib/media-card"

/*
 * A cover card as on Android Home (media-entry-card.tsx + home-mobile.css): the 3:4 cover with 12dp corners, a faint
 * bottom gradient, the progress line on top, the progress as the dark pill of the other screens' cards (.ps-tag; the
 * desktop corner was too faint on bright covers; a compact card names it under the title), the user's score bottom right, the releasing mark top right, under it
 * the title (13dp, two lines) and the season line (12dp).
 *
 * A tap opens the anime page (`/entry?id=`) or the manga page (`/manga/entry?id=`), a long press the card menu with Preview,
 * for a title with local files "Open in library explorer" and "Add to playlist" (CardMenu, 2.14). Not yet here: the
 * plugins' badges (Dub, 2.17).
 */
export const MediaEntryCard = React.memo(function MediaEntryCard({ media, type, width: outerWidth, listData, libraryData, nakamaLibraryData, showLibraryBadge, hideReleasingBadge, withScore = true, episodeTag, subline, note, seasonTop, withFormat }: {
    media: AL_BaseAnime | AL_BaseManga
    type: "anime" | "manga"
    width: number
    listData?: Anime_EntryListData | Manga_EntryListData
    libraryData?: Anime_EntryLibraryData
    nakamaLibraryData?: Anime_NakamaEntryLibraryData
    showLibraryBadge?: boolean
    hideReleasingBadge?: boolean
    withScore?: boolean
    /** the aired episode in the lower left tab ("Ep 9/12", Aired recently) instead of the progress */
    episodeTag?: string
    /** the line under the title instead of the season ("19h ago", Aired recently) */
    subline?: string
    /** a word in the accent over the season line (the relation of a related title) */
    note?: string
    /**
     * Extra room over the year line. On the anime page 2.0.32's year is an `inline-flex` <p> in a block <div>, so it sits on
     * the div's 24px line box (S22: 5dp lower than a plain 16dp line).
     */
    seasonTop?: number
    /** The format before the year ("Movie · 2021"), for related titles whose badge names only the relation */
    withFormat?: boolean
}) {
    const colors = useThemeColors()
    // part "cards" New: the card stands on its own tile (unless the screen set one), the content at the tile's inner width
    const look = useCardLook()
    const onTile = useOnTile()
    const tiled = look.tile && !onTile
    const width = tiled ? tileInner(outerWidth) : outerWidth
    const coverRadius = look.fresh ? look.coverRadius(width) : undefined
    const serverStatus = useServerStatus()
    const ts = useThemeSettings()
    const total = cardProgressTotal(type, media)
    const bar = cardProgressBar(type, media, listData)
    const label = cardProgressLabel(type, listData?.progress, total, (media as AL_BaseAnime).nextAiringEpisode?.episode)
    const watching = listData?.status === "CURRENT" || listData?.status === "REPEATING"
    const unwatched = type === "anime" && watching && ts.showAnimeUnwatchedCount
        ? cardUnwatchedCount(media as AL_BaseAnime, listData?.progress, libraryData, nakamaLibraryData) : 0
    const veiled = !!serverStatus?.settings?.anilist?.blurAdultContent && !!media.isAdult
    const title = media.title?.userPreferred || ""
    const t = useTr()
    const season = subline || cardSeasonLine(t, media, withFormat)
    const releasing = (media.status === "RELEASING" || media.status === "NOT_YET_RELEASED") && !hideReleasingBadge
    const score = withScore ? listData?.score : undefined
    const count = useUnreadCount(type, media.id, listData?.progress, unwatched)
    const compact = compactCard(width, useTabletLayout().isTablet)
    // glass (package 5): the card stands on a quiet carrier like the template's list cards (lg.css .lc.lt2)
    const glassParts = useGlassParts()
    // on a tile the tile is the carrier; the card adds none of its own
    // New (#17): the poster is the card, no carrier around it
    const glass = tiled || look.fresh ? null : glassParts
    // the box's top padding counts in its height (pt-2 / pt-3)
    const room = cardTextRoom(look, compact, { note: !!note, seasonTop })
    // the own score ends the season line, which gives up its season before the two run into each other (px-2 on the carrier)
    const fontScale = useWindowDimensions().fontScale
    const lineRoom = width - (glass ? 16 : 0), ownScore = score ? String(score / 10) : null
    // a compact card's progress stands in this line, not on the cover; Aired recently keeps its episode there and its time here
    const lineProgress = compact && !episodeTag ? label : null
    const line = compact && !episodeTag ? compactCardLine(season ?? "", lineProgress, ownScore, lineRoom, fontScale) : ownScoreLine(season ?? "", ownScore, lineRoom, fontScale)
    const textBox = room.box ? { minHeight: room.box + (!glass && look.fresh ? 12 : 8) } : undefined
    const status = releasing && !label && !count && type === "anime" && media.status && MEDIA_STATUS_LABELS[media.status]
        ? t(...MEDIA_STATUS_LABELS[media.status]) : undefined
    const { setPreviewModalMediaId } = useMediaPreviewModal()
    const { openDirInLibraryExplorer } = useLibraryExplorer()
    const [menuAt, setMenuAt] = React.useState<CardMenuAnchor | null>(null)
    const closeMenu = React.useCallback(() => setMenuAt(null), [])
    const playlistItem = usePlaylistMenuItem(media.id, type, { local: !!libraryData || !!nakamaLibraryData, onList: !!listData })
    const pluginItems = usePluginCardMenuItems(type, media)
    // the cover gives way under the finger and flies into the page it opens (cover-flight.tsx); a blurred one does not fly
    const coverUri = getImageUrl(media.coverImage?.extraLarge || media.coverImage?.large || "")
    const { coverRef, onLoad: onCoverLoad, hidden: coverHidden, open: openEntry } = useCoverFlightSource(media.id, veiled ? "" : coverUri)
    const press = usePressScale(SCALE.pressCard)
    const fade = useImageFade()

    const card = (
        <Animated.View style={[{ width }, glass ? [glass.carrier, { borderRadius: 17, paddingBottom: 7 }] : null, press.animatedStyle]}>
        <Pressable accessibilityRole="link"
            accessibilityLabel={[title, note, season, episodeTag || label || "", score ? t(`Your score ${score / 10}`, `Deine Bewertung ${score / 10}`) : ""].filter(Boolean).join(", ")}
            accessibilityHint={t("Long press for more", "Lange drücken für mehr")}
            onPress={() => openEntry(mediaEntryHref(type, media.id))}
            onPressIn={press.pressIn}
            onPressOut={press.pressOut}
            onLongPress={event => {
                // a menu with the preview alone would only cost a tap
                if (!libraryData?.sharedPath && !playlistItem && !pluginItems.length) setPreviewModalMediaId(media.id, type)
                else setMenuAt({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY })
            }}
            delayLongPress={500}>
            <CardMenu anchor={menuAt} title={title} onClose={closeMenu}
                items={[{ id: "preview", label: t("Preview", "Vorschau"), icon: Eye, onPress: () => setPreviewModalMediaId(media.id, type) },
                    // "Open in library explorer" for a title with local files, at its folder (MediaEntryCard handleOpenInExplorerClick)
                    ...(libraryData?.sharedPath ? [{ id: "explorer", label: t("Open in library explorer", "Im Bibliotheks-Explorer öffnen"), icon: FolderOpen,
                        onPress: () => openDirInLibraryExplorer(libraryData.sharedPath) }] : []),
                    ...(playlistItem ? [playlistItem] : []), ...pluginItems]} />
            <View>
            {/* New: the picture, shade and veil round themselves (no clipping frame: a rounded clip costs every scroll frame) */}
            <View ref={coverRef} collapsable={false} className={cn("aspect-[3/4] w-full bg-sm-surface-raised", !look.fresh && "overflow-hidden rounded-surface-sm")}
                style={coverRadius != null ? { borderRadius: coverRadius } : undefined}>
                <Image cachePolicy="memory-disk"
                    source={coverUri}
                    recyclingKey={String(media.id)}
                    contentFit="cover"
                    transition={fade}
                    onLoad={onCoverLoad}
                    blurRadius={veiled ? 24 : 0}
                    style={{ position: "absolute", inset: 0, borderRadius: coverRadius, opacity: coverHidden ? 0 : veiled ? 0.8 : 1 }}
                    accessibilityIgnoresInvertColors
                />
                {/* MediaCardBodyBottomGradient: the lower 40% fades to #0c0c0c at .8 */}
                {coverRadius != null ? <View pointerEvents="none" style={coverShade(width, coverRadius)} />
                    : <View pointerEvents="none" className="absolute inset-x-0 -bottom-1 h-[40%]"
                        style={{ opacity: 0.8, backgroundImage:"linear-gradient(0deg, #0c0c0c, rgba(12,12,12,0))" }} />}
                {veiled && <View pointerEvents="none" className="absolute inset-0 bg-black/30" style={coverRadius != null ? { borderRadius: coverRadius } : undefined} />}
                {/* one tab per corner (coverCorners): score and library, season, the progress or episode, DUB */}
                <CoverBadges media={media} type={type} inLibrary={!!showLibraryBadge && !!libraryData}
                    badge={count ? String(count) : undefined} badgeIcon={count ? (type === "anime" ? CirclePlay : BookOpen) : undefined} badgeFirst={false}
                    tag={episodeTag ?? (lineProgress ? undefined : label ?? status)} tagKind={episodeTag ? "episode" : label ? "progress" : "status"} compact={compact} width={width} />
            </View>
            {/* the progress under the cover (4.6.0): on the picture it ran under the corner tabs */}
            {!!bar && (
                <View pointerEvents="none" style={{ top: "100%", marginTop: 3 }} className="absolute left-0 right-0 h-[3px] overflow-hidden rounded-full bg-sm-surface-control">
                    <View style={{ width: `${bar.percent}%`, backgroundColor: bar.current ? colors.smAccentStrong : colors.smTextSubtle }} className="h-full rounded-full" />
                </View>
            )}
            </View>
            {/* Stresstest 15: New's text room is fixed (two title lines and the season line), the date right under the title */}
            <View className={glass ? "gap-1 px-2 pt-2" : look.fresh ? "gap-1 pt-3" : "gap-1 pt-2"} style={textBox}>
                <Text numberOfLines={2} textBreakStrategy="simple" className={compact ? "text-[12px] font-medium leading-[16px]" : "text-[13px] font-medium leading-[18px]"}>{breakableTitle(title)}</Text>
                {!!note && <Text numberOfLines={1} className="text-xs font-semibold text-sm-accent">{note}</Text>}
                {(!!line.meta || !!line.score) && <View className="flex-row items-center gap-2" style={seasonTop ? { paddingTop: seasonTop } : undefined}>
                    <View className="min-w-0 shrink flex-row">{!!line.meta && <YearEndText text={line.meta} className="text-xs text-sm-text-subtle" />}</View>
                    {/* the own score (4.6.0): under the cover, so the cover's corners keep one tab each */}
                    {!!line.score && <View className="ml-auto flex-row items-center gap-0.5">
                        <Star size={11} color={colors.smAccent} fill={colors.smAccent} />
                        <Text className="text-xs font-bold text-sm-accent" style={{ fontVariant: ["tabular-nums"] }}>{line.score}</Text>
                    </View>}
                </View>}
            </View>
        </Pressable>
        </Animated.View>
    )
    return tiled ? <GlassTile width={outerWidth}>{card}</GlassTile> : card
})

/** The unwatched episodes, else the unread chapters of a manga (Settings: show unread count) */
function useUnreadCount(type: "anime" | "manga", mediaId: number, progress: number | undefined, unwatched: number) {
    const ts = useThemeSettings()
    const mangaData = useAtomValue(__mangaLibrary_latestChapterNumbersAtom)
    if (unwatched > 0) return unwatched
    const unread = type === "manga" && ts.showMangaUnreadCount
        ? getMangaEntryUnreadState(mediaId, progress || 0, mangaData.latestChapterNumbers, mangaData.storedProviders, mangaData.storedFilters)
        : null
    return unread?.known && unread.unread > 0 ? unread.unread : 0
}

/**
 * Classic's shade (the lower 40% of the 3:4 cover, reaching 4 dp past its foot, fading to #0c0c0c at .8) without the clip:
 * only the part inside the cover, its foot rounded with the cover, starting at the shade's alpha at that height.
 */
function coverShade(width: number, radius: number) {
    const length = (width * 4) / 3 * 0.4
    const foot = Math.max(0, 1 - 4 / length)
    return {
        position: "absolute" as const, left: 0, right: 0, bottom: 0, height: length - 4, opacity: 0.8,
        borderBottomLeftRadius: radius, borderBottomRightRadius: radius,
        backgroundImage: `linear-gradient(0deg, rgba(12,12,12,${foot.toFixed(4)}), rgba(12,12,12,0))`,
    }
}
