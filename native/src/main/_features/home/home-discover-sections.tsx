import type { Anime_UpcomingEpisode } from "@/api/generated/types"
import { useAnilistListAnime } from "@/api/hooks/anilist.hooks"
import { useGetUpcomingEpisodes } from "@/api/hooks/anime_entries.hooks"
import { useCoverFlightSource } from "@/components/shared/cover-flight"
import { TextAction } from "@/components/shared/phone-kit"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { useAppLanguage, useTr } from "@/lib/app-language"
import { dateFnsLocale } from "@/lib/i18n/format"
import { getImageUrl } from "@/lib/server/assets"
import { backdropImageOf, heroFanartIds } from "@/lib/helpers/media-images"
import { useHeroBackdrop } from "@/main/discover/_lib/hero-fanart"
import { getSpoilerFreeAnimeImage, useEpisodeSpoilerState, useMissingEpisodeSpoilers } from "@/lib/theme/anime-spoilers"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useThemeColors } from "@/lib/theme/appearance"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { useMediaPreviewModal } from "@/main/_features/media/_containers/media-preview-phone"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { CAROUSEL_AUTOPLAY_MS, nextCarouselPlace } from "@/lib/motion"
import { FlashList, type FlashListRef } from "@shopify/flash-list"
import { addSeconds } from "date-fns/addSeconds"
import { formatDistanceToNow } from "date-fns/formatDistanceToNow"
import { Image } from "expo-image"
import { useImageFade } from "@/components/ui/core/image-fade"
import { useIsFocused } from "expo-router"
import React from "react"
import { PixelRatio, Pressable, useWindowDimensions, View } from "react-native"
import { snapRow } from "@/components/shared/cover-layout"
import { useReducedMotion } from "react-native-reanimated"

/** The trending title the header shows changes every 12 s, among the first 12 that are out (discover-trending.tsx). */
const FEATURE_ROTATE_MS = 12_000
const FEATURE_COUNT = 12

/**
 * Home's vertical scroll is moving (home-screen.tsx spreads these on its ScrollView): the header's next title and the
 * carousel's next card wait for the next tick, so no new picture is decoded and uploaded in the middle of a swipe.
 */
const homeScroll = { moving: false }
export const homeScrollHandlers = {
    onScrollBeginDrag: () => { homeScroll.moving = true },
    onScrollEndDrag: () => { homeScroll.moving = false },
    onMomentumScrollBegin: () => { homeScroll.moving = true },
    onMomentumScrollEnd: () => { homeScroll.moving = false },
}

type FeatureMedia = { id: number, bannerImage?: string | null, coverImage?: { extraLarge?: string | null, large?: string | null, medium?: string | null } | null }

/** The card's picture: ani.zip's Fanart, else (answer without one, failed or slower than 600 ms) the banner, else the cover */
function FeatureBackdrop({ media }: { media: FeatureMedia }) {
    const { uri } = useHeroBackdrop(media, "ask")
    const ts = useThemeSettings()
    if (!uri) return null
    // spoiler protection with pictures hidden: the big scene picture is blurred too (4.5.1, Nick)
    return <Image source={getImageUrl(uri)} recyclingKey={String(media.id)} cachePolicy="memory-disk" contentFit="cover"
        blurRadius={ts.hideAnimeSpoilers && ts.hideAnimeSpoilerThumbnails ? 22 : 0}
        transition={{ duration: 320, effect: "cross-dissolve" }}
        style={{ position: "absolute", inset: 0, borderRadius: 16 }} accessibilityIgnoresInvertColors />
}

/** Asks for the next title's Fanart while the current one shows; draws nothing */
function FeatureBackdropAhead({ media }: { media: FeatureMedia }) {
    useHeroBackdrop(media, "ask")
    return null
}

/**
 * Home's "Discover header" when it is the first section (discover-page-header.tsx + home-mobile.css `.home-discover-card`):
 * a trending title's own picture as the card, 16:9 up to 16rem (tablet 21:9 up to 22rem), its name on a neutral scrim and
 * one "Preview" action; a tap opens its preview.
 */
export function HomeDiscoverFeature() {
    const t = useTr()
    const { rail } = useTabletLayout()
    const { setPreviewModalMediaId } = useMediaPreviewModal()
    const { data, isError, refetch } = useAnilistListAnime({ page: 1, perPage: 20, sort: ["TRENDING_DESC"] }, true)
    const released = React.useMemo(() => (data?.Page?.media ?? []).filter(Boolean).filter(media => media.status !== "NOT_YET_RELEASED").slice(0, FEATURE_COUNT), [data])
    const [index, setIndex] = React.useState(0)
    // only while Home is in front: a visited tab stays mounted, and turning a card nobody sees re-renders and redraws it
    const focused = useIsFocused()
    // "Scroll carousels automatically" off (settings → Appearance) keeps the first title
    const autoScroll = !useThemeSettings().disableCarouselAutoScroll
    React.useEffect(() => {
        if (!focused || !autoScroll || released.length < 2) return
        const timer = setInterval(() => {
            if (!homeScroll.moving) setIndex(i => (i + 1) % released.length)
        }, FEATURE_ROTATE_MS)
        return () => clearInterval(timer)
    }, [focused, autoScroll, released.length])
    const media = released[index % Math.max(1, released.length)]
    // ani.zip's Fanart for the title in view; the next one asks ahead so the turn shows its picture at once (heroFanartIds)
    const nextId = heroFanartIds(released.map(item => item.id), index % Math.max(1, released.length), true)[1]
    const next = nextId === undefined ? undefined : released.find(item => item.id === nextId)
    // CSS keeps the full width and caps the height (aspect-ratio + max-height); RN's aspectRatio would narrow the card instead
    const [width, setWidth] = React.useState(0)
    const height = Math.min(width / (rail ? 21 / 9 : 16 / 9), rail ? 352 : 256)

    if (!media && isError) return (
        <View className="my-3 rounded-surface bg-sm-surface p-5">
            <Text accessibilityRole="alert" className="text-sm-text-muted">{t("This section could not load. AniList may be busy or unreachable.", "Dieser Bereich konnte nicht geladen werden. AniList ist vielleicht ausgelastet oder nicht erreichbar.")}</Text>
            <View className="-mx-2 mt-2 items-start">
                <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void refetch()} />
            </View>
        </View>
    )
    if (!media && data) return null
    if (!media) return <View accessibilityRole="progressbar" accessibilityLabel={t("Spotlight", "Im Fokus")} onLayout={event => setWidth(event.nativeEvent.layout.width)}
        style={{ height: height || undefined, minHeight: 192 }} className="my-3 rounded-surface bg-sm-surface-raised" />
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t("Trending now", "Gerade angesagt")}: ${media.title?.userPreferred ?? ""}, ${t("Preview", "Vorschau")}`}
            onPress={() => setPreviewModalMediaId(media.id, "anime")}
            onLayout={event => setWidth(event.nativeEvent.layout.width)}
            style={{ height: height || undefined, minHeight: 192 }}
            className="my-3 w-full justify-end rounded-surface bg-sm-surface-control active:opacity-90"
        >
            {/* no clipping frame: the picture and the scrim round themselves (rounded-surface, 16dp) */}
            {/* the scrim stays dark in both modes (over a picture), so its words keep the dark mode's text colours */}
            <FeatureBackdrop media={media} />
            {next && next.id !== media.id && <FeatureBackdropAhead media={next} />}
            <View className="items-start gap-1 rounded-b-[16px] px-4 pb-4 pt-12"
                style={{ backgroundImage: "linear-gradient(180deg, rgba(12,12,14,0), rgba(12,12,14,0.82) 45%, rgba(12,12,14,0.94))" }}>
                <Text className="text-[13px] text-[#b6b6bc]">{t("Trending now", "Gerade angesagt")}</Text>
                <Text numberOfLines={2} className="text-lg font-bold leading-[23px] text-[#ededf0]">{media.title?.userPreferred}</Text>
                <View className="mt-2 min-h-11 justify-center rounded-full bg-brand-500 px-4">
                    <Text className="text-[13px] font-semibold text-white">{t("Preview", "Vorschau")}</Text>
                </View>
            </View>
        </Pressable>
    )
}

/**
 * Upcoming episodes of the user's anime list (upcoming-episodes.tsx), only while the library has entries: one wide card per
 * show (tablet 22rem), its picture dimmed, the anime, the episode and when it airs; a tap opens the anime page. Like the
 * web carousel's autoplay it moves one card on every 5 s while Home is shown, back to the first after the last; a swipe
 * restarts the wait. Off with "Scroll carousels automatically" off and with reduced motion; "Smaller episode cards" narrows them.
 */
export function LibraryUpcomingEpisodes({ hasEntries }: { hasEntries: boolean }) {
    const t = useTr()
    const { data, isError, refetch } = useGetUpcomingEpisodes()
    const { width } = useWindowDimensions()
    const { rail } = useTabletLayout()
    const ts = useThemeSettings()
    const spoilerActive = useMissingEpisodeSpoilers(ts)
    const episodes = data?.episodes ?? []
    // "Smaller episode cards" (settings → Appearance): about three quarters wide, so the next card shows beside it
    // the step on whole device pixels, so the carousel snaps without drift (snapRow)
    const { width: cardWidth, step, snapInterval } = snapRow(ts.smallerEpisodeCarouselSize ? (rail ? 264 : Math.round((width - 32) * 0.72)) : (rail ? 352 : width - 32), PixelRatio.get(), 16)
    const list = React.useRef<FlashListRef<Anime_UpcomingEpisode>>(null)
    const [listWidth, setListWidth] = React.useState(0)
    // snap places: the last one shows the last card at the row's end
    const visible = listWidth > 0 ? Math.max(1, Math.floor((listWidth - 32 + 16) / step)) : 1
    const autoplay = useCarouselAutoplay(hasEntries && !ts.disableCarouselAutoScroll ? Math.max(0, episodes.length - visible + 1) : 0,
        place => list.current?.scrollToOffset({ offset: place * step, animated: true }))
    if (!hasEntries || !episodes.length) {
        // still loading: the section keeps its place, so nothing below it moves; loaded and empty: say why instead of leaving the section out without a word
        if (hasEntries && !data && !isError) return (
            <View accessibilityRole="progressbar" accessibilityLabel={t("Upcoming episodes", "Kommende Folgen")} className="gap-3">
                <View>
                    <SectionTitle>{t("Upcoming episodes", "Kommende Folgen")}</SectionTitle>
                    <Text className="text-sm-text-muted">{t("Based on your anime list", "Aus deiner Anime-Liste")}</Text>
                </View>
                <View style={{ width: cardWidth, height: cardWidth / 2 }} className="rounded-surface bg-sm-surface-raised" />
            </View>
        )
        return (
            <View className="gap-3">
                <SectionTitle>{t("Upcoming episodes", "Kommende Folgen")}</SectionTitle>
                <View className="rounded-surface bg-sm-surface p-5">
                    <Text accessibilityRole={isError ? "alert" : undefined} className="text-sm-text-muted">{isError
                        ? t("Upcoming episodes could not load.", "Kommende Folgen konnten nicht geladen werden.")
                        : t("No upcoming episodes. They show for anime in your library that are still airing.", "Keine kommenden Folgen. Sie erscheinen für Anime in deiner Bibliothek, die noch laufen.")}</Text>
                    {isError && <View className="-mx-2 mt-2 items-start">
                        <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void refetch()} />
                    </View>}
                </View>
            </View>
        )
    }
    return (
        <View className="gap-3">
            <View>
                <SectionTitle>{t("Upcoming episodes", "Kommende Folgen")}</SectionTitle>
                <Text className="text-sm-text-muted">{t("Based on your anime list", "Aus deiner Anime-Liste")}</Text>
            </View>
            <FlashList
                ref={list}
                horizontal
                data={episodes}
                keyExtractor={item => String(item.mediaId)}
                renderItem={({ item }) => <UpcomingCard item={item} width={cardWidth} spoilerActive={spoilerActive} />}
                ItemSeparatorComponent={Gap}
                showsHorizontalScrollIndicator={false}
                onLayout={event => setListWidth(event.nativeEvent.layout.width)}
                onScrollBeginDrag={autoplay.onTouch}
                onMomentumScrollEnd={event => autoplay.onSettled(Math.round(event.nativeEvent.contentOffset.x / step))}
                snapToInterval={snapInterval}
                snapToAlignment="start"
                decelerationRate="fast"
                style={{ marginHorizontal: -16 }}
                contentContainerStyle={{ paddingHorizontal: 16 }}
            />
        </View>
    )
}

function Gap() {
    return <View style={{ width: 16 }} />
}

/**
 * embla-carousel-autoplay (delay 5000, stopOnInteraction false): every CAROUSEL_AUTOPLAY_MS one place on (nextCarouselPlace)
 * while the screen is focused; a touch restarts the wait, a swipe's end is the new place. The scroll itself is the list's own
 * animated scroll (native, off the JS thread).
 */
function useCarouselAutoplay(places: number, scrollTo: (place: number) => void) {
    const focused = useIsFocused()
    const reduceMotion = useReducedMotion()
    const place = React.useRef(0)
    const [restart, setRestart] = React.useState(0)
    const go = React.useEffectEvent(() => {
        if (homeScroll.moving) return
        place.current = nextCarouselPlace(place.current, places)
        scrollTo(place.current)
    })
    React.useEffect(() => {
        if (!focused || reduceMotion || places < 2) return
        const timer = setInterval(go, CAROUSEL_AUTOPLAY_MS)
        return () => clearInterval(timer)
    }, [focused, reduceMotion, places, restart])
    return {
        onTouch: () => setRestart(n => n + 1),
        onSettled: (at: number) => {
            place.current = Math.max(0, Math.min(places - 1, at))
        },
    }
}

/** The card shows its still dimmed over sm-surface */
const UPCOMING_OPACITY = 0.5

const UpcomingCard = React.memo(function UpcomingCard({ item, width, spoilerActive }: { item: Anime_UpcomingEpisode, width: number, spoilerActive: boolean }) {
    const language = useAppLanguage()
    const colors = useThemeColors()
    const look = React.useMemo(() => ({ opacity: UPCOMING_OPACITY, ground: colors.smSurface }), [colors])
    const t = useTr()
    const fade = useImageFade()
    const ts = useThemeSettings()
    const serverStatus = useServerStatus()
    const anime = item.baseAnime
    const spoiler = useEpisodeSpoilerState(ts, { mediaId: item.mediaId, episodeNumber: item.episodeNumber, spoilerMode: "replace", spoilerActive })
    const image = item.episodeMetadata?.image || backdropImageOf(anime, item.fanartImage)
    const shown = spoiler.replaceImage ? getSpoilerFreeAnimeImage(anime, item.fanartImage) || image : image
    const veiled = !!serverStatus?.settings?.anilist?.blurAdultContent && !!anime?.isAdult
    const title = anime?.title?.userPreferred ?? ""
    // the airing time itself: the seconds left are those of the moment the list was loaded
    const at = item.airingAt ? new Date(item.airingAt * 1000) : addSeconds(new Date(), item.timeUntilAiring ?? 0)
    const when = formatDistanceToNow(at, { addSuffix: true, ...dateFnsLocale(language) })
    // the still narrows into the page's cover and cross-fades into it (cover-flight.tsx); a blurred one does not fly
    const shownUri = shown ? getImageUrl(shown) : ""
    const { coverRef, onLoad, hidden, open } = useCoverFlightSource(item.mediaId, veiled ? "" : shownUri,
        getImageUrl(anime?.coverImage?.extraLarge || anime?.coverImage?.large || ""), look)
    return (
        <Pressable accessibilityRole="link" accessibilityLabel={`${title}, ${t(`Episode ${item.episodeNumber}`, `Folge ${item.episodeNumber}`)}, ${when}`}
            onPress={() => open(`/entry?id=${item.mediaId}`)} style={{ width }} className="gap-2 active:opacity-85">
            <View ref={coverRef} collapsable={false} className="aspect-[2/1] w-full rounded-xl bg-sm-surface">
                {!!shownUri && <Image source={shownUri} contentFit="cover" blurRadius={veiled ? 24 : 0} recyclingKey={String(item.mediaId)}
                    cachePolicy="memory-disk" transition={fade} onLoad={onLoad}
                    style={{ position: "absolute", inset: 0, borderRadius: 12, opacity: hidden ? 0 : look.opacity }} accessibilityIgnoresInvertColors />}
            </View>
            <View>
                <Text numberOfLines={1} className="w-[80%] text-base font-semibold">{title}</Text>
                <View className="flex-row items-center justify-between gap-2">
                    <Text numberOfLines={1} className="shrink text-base font-medium">{t(`Episode ${item.episodeNumber}`, `Folge ${item.episodeNumber}`)}</Text>
                    <Text numberOfLines={2} className="text-right text-sm text-sm-text-muted">{when}</Text>
                </View>
            </View>
        </Pressable>
    )
})
