import type { AnilistAnime, AnilistManga } from "@/api/types"
import { CardMenu, type CardMenuAnchor } from "@/components/shared/card-menu"
import { useCardListItems } from "@/features/media/logic/use-card-list-items"
import { useCoverFlightSource } from "@/components/shared/cover-flight"
import { FORMAT_LABELS } from "@/components/shared/phone-kit"
import { FeatureBones } from "@/components/shared/cover-bones"
import { PhoneCoverCard } from "@/components/shared/cover-card"
import { MEDIA_STATUS_LABELS, seasonYearLabel } from "@/features/media/logic/media-labels"
import { useImageFade } from "@/components/ui/core/image-fade"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { airedEpisodesOf } from "@/lib/helpers/media"
import { getImageUrl } from "@/lib/server/assets"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useIsTabletScreen } from "@/lib/device/use-tablet-ui"
import { useMediaPreviewModal } from "@/features/media/media-preview-phone"
import { mediaEntryHref } from "@/features/media/logic/media-card"
import { useServerStatus } from "@/state/use-server-status"
import { listStatusLabel, scoreLabel } from "@/features/discover/logic/discover-phone"
import { useDiscoverEntry } from "@/features/discover/logic/discover-phone-hooks"
import { featureCardWidth, featureGap, snapRow } from "@/components/shared/cover-layout"
import { Image } from "expo-image"
import Eye from "lucide-react-native/icons/eye"
import React from "react"
import { type NativeScrollEvent, type NativeSyntheticEvent, PixelRatio, Pressable, ScrollView, useWindowDimensions, View } from "react-native"
import { heroFanartIds } from "@/lib/helpers/media-images"
import { type HeroFanartMode, useHeroBackdrop } from "@/features/discover/logic/hero-fanart"
import type { Media, MediaType } from "@/features/discover/discover-row-data"
import { useDiscoverLook } from "@/features/discover/discover-look-context"


/** The first trending titles as wide picture cards; swipe for the next. On a phone two and a peek of the third (P17). */
export function Spotlight({ items, type, loading, stale }: { items: Media[], type: MediaType, loading: boolean, stale: boolean }) {
    const t = useTr()
    const { width } = useWindowDimensions()
    const tablet = useIsTabletScreen()
    // the card in view: only it and the next ask ani.zip for their Fanart (heroFanartIds)
    const [visible, setVisible] = React.useState(0)
    // the cards past the edge are built with the first swipe, their room is there before
    const [swiped, setSwiped] = React.useState(false)
    const swipe = () => setSwiped(true)
    if (loading) return <FeatureBones label={t("Loading the spotlight", "„Im Fokus“ wird geladen")} />
    if (!items.length) return null
    const gutter = 16
    // at most 86 % of the window and 352dp, on a phone two across (featureCardWidth); a single card takes the whole
    // row. The step is on whole device pixels, so the spotlight snaps without drift (snapRow)
    const compact = !tablet && items.length > 1
    const { width: cardWidth, snapInterval } = snapRow(items.length === 1 ? Math.min(width - gutter * 2, 1152) : featureCardWidth(width, tablet), PixelRatio.get(), featureGap(tablet))
    const asking = type === "anime" ? heroFanartIds(items.map(media => media.id), visible) : []
    const shown = swiped ? items : items.slice(0, Math.ceil(width / snapInterval))
    const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) => setVisible(Math.round(event.nativeEvent.contentOffset.x / Math.max(1, snapInterval)))
    return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t("Spotlight", "Im Fokus")} accessibilityState={{ busy: stale }}
            snapToInterval={snapInterval} snapToAlignment="start" decelerationRate="fast" onMomentumScrollEnd={settle} onScrollEndDrag={settle} onScrollBeginDrag={swipe} onScroll={swipe} scrollEventThrottle={64}
            style={{ marginHorizontal: -gutter, opacity: stale ? 0.5 : 1 }} contentContainerStyle={{ paddingLeft: gutter, paddingRight: gutter + (items.length - shown.length) * snapInterval, gap: featureGap(tablet) }}>
            {shown.map(media => <FeatureCard key={media.id} media={media} type={type} width={cardWidth} compact={compact}
                fanartMode={type !== "anime" ? "skip" : asking.includes(media.id) ? "ask" : "hold"} />)}
        </ScrollView>
    )
}

/**
 * A spotlight card: banner (or the cover's upper part), title, "Fall 2026 · TV · 82%" (manga: the format only when it is
 * not plain manga); long press opens the card menu like a cover's.
 */
const FEATURE_COVER_LOOK = { position: { top: "20%" } } as const
/** `rounded-surface` (1rem) in dp */
const FEATURE_RADIUS = 16
/** `rounded-surface-sm` (0.75rem): the phone's two-across picture, as the covers of the rows */
const COMPACT_FEATURE_RADIUS = 12
/** New: a card's picture rounds 20dp, iOS 27's poster corner */
const NEW_CARD_RADIUS = 20
const FEATURE_SCRIM = "linear-gradient(180deg, rgba(12,12,14,0) 20%, rgba(12,12,14,0.65) 55%, rgba(12,12,14,0.9) 100%)"
/** New: the glass rim of iOS 27's cards, a light hairline around the picture */
const FEATURE_RIM = "inset 0px 0px 0px 1px rgba(255,255,255,0.16)"

const FeatureCard = React.memo(function FeatureCard({ media, type, width, compact, fanartMode }: {
    media: Media
    type: MediaType
    width: number
    /** Phone, two across: the picture 16:9 on top, title and season under it */
    compact: boolean
    fanartMode: HeroFanartMode
}) {
    const t = useTr()
    const fade = useImageFade()
    const { setPreviewModalMediaId } = useMediaPreviewModal()
    const [menuAt, setMenuAt] = React.useState<CardMenuAnchor | null>(null)
    const closeMenu = React.useCallback(() => setMenuAt(null), [])
    const title = media.title?.userPreferred || media.title?.romaji || media.title?.english || ""
    const format =media.format && !(type === "manga" && media.format === "MANGA") ? FORMAT_LABELS[media.format] : undefined
    const hideScore = !!useServerStatus()?.settings?.anilist?.hideAudienceScore
    const meta = [seasonYearLabel(t, media), format ? t(...format) : "", scoreLabel(t, media.meanScore, hideScore)].filter(Boolean).join(" · ")
    // ani.zip's Fanart (anime in view and the next) before the banner; no picture while its answer is still on the way
    const backdrop = useHeroBackdrop(media, fanartMode)
    const spoilerTheme = useThemeSettings()
    const spoilerBlur = type === "anime" && !!spoilerTheme.hideAnimeSpoilers && !!spoilerTheme.hideAnimeSpoilerThumbnails
    // always a sharp picture. With spoiler pictures hidden the scene picture gives way to the cover (key art, no
    // spoiler) instead of a blur; without a banner the cover too
    const coverUri = media.coverImage?.extraLarge || media.coverImage?.large || ""
    const coverFallback = spoilerBlur || (!backdrop.fanart && !media.bannerImage)
    const pictureUri = getImageUrl(spoilerBlur ? coverUri : backdrop.uri)
    // the banner narrows into the page's cover and cross-fades into it (cover-flight.tsx)
    const { coverRef, onLoad, hidden, open } = useCoverFlightSource(media.id, pictureUri, getImageUrl(coverUri),
        coverFallback ? FEATURE_COVER_LOOK : undefined)
    const listItems = useCardListItems(media, type, open)
    const look = useDiscoverLook()
    const radius = look.fresh ? compact ? NEW_CARD_RADIUS : look.spotlightRadius : compact ? COMPACT_FEATURE_RADIUS : FEATURE_RADIUS
    const menu = <CardMenu anchor={menuAt} title={title} onClose={closeMenu}
        items={[{ id: "preview", label: t("Preview", "Vorschau"), icon: Eye, onPress: () => setPreviewModalMediaId(media.id, type) }, ...listItems]} />
    const picture = <Image
        source={pictureUri}
        recyclingKey={String(media.id)}
        cachePolicy="memory-disk"
        contentFit="cover"
        // A cover in place of a banner shows its upper part (faces, logo) rather than the middle band.
        contentPosition={coverFallback ? FEATURE_COVER_LOOK.position : "center"}
        transition={fade}
        onLoad={onLoad}
        // the card has no clipping frame (a clip per card costs every frame of a scroll): the picture and the scrim round themselves
        style={{ position: "absolute", inset: 0, borderRadius: radius, opacity: hidden ? 0 : 1 }}
        accessibilityIgnoresInvertColors
    />
    if (compact) {
        // the short line: season and score; the format stays in the card's name
        const shortMeta = [seasonYearLabel(t, media), scoreLabel(t, media.meanScore, hideScore)].filter(Boolean).join(" · ")
        const cardPress = (
            <Pressable
                style={{ width }}
                accessibilityRole="link"
                accessibilityLabel={[title, meta].filter(Boolean).join(", ")}
                accessibilityHint={t("Long press for more", "Lange drücken für mehr")}
                onPress={() => open(mediaEntryHref(type, media.id))}
                onLongPress={event => setMenuAt({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY })}
                delayLongPress={500}
                className={cn(look.fresh ? "gap-3" : "gap-2", "active:opacity-80")}
            >
                {menu}
                {/* the picture is the flight's source: the banner narrows into the page's cover from here */}
                <View ref={coverRef} collapsable={false} className={cn("aspect-video w-full bg-sm-surface-control", !look.fresh && "rounded-surface-sm")}
                    style={look.fresh ? { borderRadius: radius } : undefined}>{picture}</View>
                <View className="gap-0.5 px-0.5">
                    <Text numberOfLines={2} className="text-[14px] font-semibold leading-[19px]" style={look.fresh ? { minHeight: 38 } : undefined}>{title}</Text>
                    {!!shortMeta && <Text numberOfLines={1} className="text-xs text-sm-text-subtle" style={{ fontVariant: ["tabular-nums"] }}>{shortMeta}</Text>}
                </View>
            </Pressable>
        )
        // New: the banner itself is the card, no tile around it
        return cardPress
    }
    return (
        <Pressable
            ref={coverRef}
            collapsable={false}
            style={look.fresh ? { width, minHeight: look.spotlightMinHeight, borderRadius: radius, padding: 20 } : { width }}
            accessibilityRole="link"
            accessibilityLabel={[title, meta].filter(Boolean).join(", ")}
            accessibilityHint={t("Long press for more", "Lange drücken für mehr")}
            onPress={() => open(mediaEntryHref(type, media.id))}
            onLongPress={event => setMenuAt({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY })}
            delayLongPress={500}
            className="min-h-[216px] justify-end gap-1.5 rounded-surface bg-sm-surface-control p-4 active:opacity-90"
        >
            {menu}
            {picture}
            {/* the neutral scrim under the text: dark soon, in the resume tile's near-black, so the title also reads
                on bright, busy pictures */}
            <View pointerEvents="none" className="absolute inset-0 rounded-surface"
                style={look.fresh ? { backgroundImage: FEATURE_SCRIM, borderRadius: radius, boxShadow: FEATURE_RIM } : { backgroundImage: FEATURE_SCRIM }} />
            <Text numberOfLines={look.fresh ? 3 : 4} className={look.fresh ? "text-[22px] font-bold leading-[27px] text-white" : "text-[17px] font-bold leading-[22px] text-white"}>{title}</Text>
            {!!meta && <Text className={look.fresh ? "text-[14px] font-medium text-white/85" : "text-[13px] text-white/80"} style={{ fontVariant: ["tabular-nums"] }}>{meta}</Text>}
        </Pressable>
    )
})

/**
 * A cover of the rows, with what MediaEntryCard shows on the phone: the library mark in the score's tab, lower left the
 * episodes left (with the theme's unwatched count) and the episode (aired rows) or whether it is airing or upcoming. Under the title the list status in the accent, else season and year (manga: start year; season
 * rows: the score they are sorted by).
 */
export const DiscoverCover = React.memo(function DiscoverCover({ media, type, width, tag, after, line = "season", releaseMark = true }: {
    media: Media
    type: MediaType
    width: number
    /** Bottom-left mark instead of the release status (aired rows: the episode) */
    tag?: string
    /** After the list status (aired rows: how long ago); the card's name then lists every part */
    after?: string
    line?: "season" | "score"
    /** Off where the row says it already (Coming soon) */
    releaseMark?: boolean
}) {
    const t = useTr()
    const serverStatus = useServerStatus()
    const { showAnimeUnwatchedCount } = useThemeSettings()
    const { listData, libraryData } = useDiscoverEntry(type, media.id)
    const status = listStatusLabel(t, type, listData?.status)
    const title = media.title?.userPreferred || media.title?.romaji || media.title?.english || ""
    // the score stands on the cover as 0–10 (CoverBadges), so the line names the season, not "88%"
    const fallback = type === "manga" ? String(media.startDate?.year ?? "") : seasonYearLabel(t, media)
    const total = type === "anime" ? (media as AnilistAnime).episodes : (media as AnilistManga).chapters
    const watching = listData?.status === "CURRENT" || listData?.status === "REPEATING"
    // As MediaEntryCard's unwatched badge: the library's count when the files are there, else the aired episodes not seen.
    const fresh = type === "anime" && watching && showAnimeUnwatchedCount ? (libraryData?.mainFileCount ? libraryData.unwatchedCount
        : Math.max(0, airedEpisodesOf(media as AnilistAnime) - (listData?.progress ?? 0))) : 0
    // named as My lists names the same count; the library has its mark in the score's tab, as everywhere
    const badge = fresh > 0 ? t(`${fresh} left`, `${fresh} offen`) : undefined
    const release = releaseMark && (media.status === "RELEASING" || media.status === "NOT_YET_RELEASED") ? t(...MEDIA_STATUS_LABELS[media.status]) : undefined
    const meta = after
        ? <>{!!status && <><Text className="text-xs font-semibold text-sm-accent">{status}</Text>{" · "}</>}{after}</>
        : status || fallback
    // New: the poster is the card (PhoneCoverCard's look), no tile around it
    const card = <PhoneCoverCard media={media} type={type} width={width} blurAdult={!!serverStatus?.settings?.anilist?.blurAdultContent}
        badge={badge} badgeFirst={false} inLibrary={!!libraryData?.mainFileCount} tag={tag ?? release} meta={meta} metaTone={!after && status ? "accent" : undefined}
        label={after ? [title, tag, status, after].filter(Boolean).join(", ") : undefined}
        progress={listData?.progress && listData.status !== "COMPLETED" ? { value: listData.progress, total: total ?? 0 } : undefined} />
    return card
})
