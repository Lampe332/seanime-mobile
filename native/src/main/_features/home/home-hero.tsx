import type { AL_BaseAnime, Anime_Episode, Continuity_WatchHistory } from "@/api/generated/types"
import { useAnilistListAnime } from "@/api/hooks/anilist.hooks"
import { getEpisodeMinutesRemaining, getEpisodePercentageComplete, useGetContinuityWatchHistory } from "@/api/hooks/continuity.hooks"
import { FLOATING_HEAD_ROW } from "@/components/shared/page-head"
import { pageTop } from "@/components/shared/page-top"
import { TextAction } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { useGlass } from "@/components/ui/glass/glass-surface"
import { ScreenGlow } from "@/components/ui/glass/screen-glow"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { useRouter } from "@/lib/navigation"
import { getImageUrl } from "@/lib/server/assets"
import { usePalette } from "@/lib/theme/appearance"
import { glowAlphaAt, glowStops } from "@/lib/theme/glass-rules"
import { glowGround } from "@/lib/theme/palette"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { usePart } from "@/lib/theme/use-ui-settings"
import { useHeroBackdrop } from "@/main/discover/_lib/hero-fanart"
import { formatLabel } from "@/main/_features/media/_lib/media-labels"
import { heroPictureOf, isTallHero } from "@/lib/helpers/media-images"
import { usePlayNext } from "@/main/_atoms/playback.atoms"
import { IN_APP_PLAYER_READY } from "@/main/_features/player/player-availability"
import { Image } from "expo-image"
import { atom, useAtomValue, useSetAtom } from "jotai"
import React from "react"
import { ScrollView, useWindowDimensions, View } from "react-native"
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { type HeroPage, heroFade, heroHeadFade, heroPages, heroWordsOpacity, homeHeadSlots, homeTintAlpha } from "./home-hero-model"
import { resumeHomeEpisode } from "./home-playback"
import { useFreshLabel } from "./resume-tile-parts"

/*
 * 4.6.0 package 10a, part "home-header" New (template 2 home): a hero carousel at the top of Home, up to 5 pages you swipe
 * through, each the title's picture fading into the page with its name, a short line about it and one button that opens
 * its anime page, or for a title from Continue watching starts its next episode. Part "cover-color" New tints the hero and the screen's glass light with the title's AniList cover colour.
 */

/** The cover colour of the hero page in view (null without the hero or with part "cover-color" Classic) */
const homeHeroColorAtom = atom<string | null>(null)

/** Home's screen light (package 5): the accent, with the hero page's cover colour while the hero shows one */
export function HomeGlow() {
    return <ScreenGlow color={useAtomValue(homeHeroColorAtom)} />
}

/** The switch point of part "home-header" (homeHeadSlots): the page head as it was, or the hero */
export function HomeHead({ pageHead, floatingHead, ...hero }: { pageHead: React.ReactNode, floatingHead: boolean } & Omit<HeroProps, "top">) {
    const slots = homeHeadSlots(usePart("home-header"), floatingHead)
    return (
        <>
            {slots.pageHead && pageHead}
            {slots.hero !== "none" && <HomeHero {...hero} top={slots.hero === "top"} />}
        </>
    )
}

type HeroProps = {
    list?: Anime_Episode[]
    top: boolean
    tinted: boolean
    /** Continue watching is still on its way: the hero waits for it, so its first page does not change once shown */
    waiting: boolean
    /** Home below already says that AniList did not answer */
    quietError: boolean
    /** How far Home has scrolled */
    scrolled: SharedValue<number>
}

function HomeHero({ list, top, tinted, waiting, quietError, scrolled }: HeroProps) {
    const t = useTr()
    const window = useWindowDimensions()
    const insets = useSafeAreaInsets()
    const palette = usePalette()
    const coverColor = usePart("cover-color") === "new"
    const glass = useGlass()
    const { data, isError, refetch } = useAnilistListAnime({ page: 1, perPage: 20, sort: ["TRENDING_DESC"] }, true)
    const { data: watchHistory } = useGetContinuityWatchHistory()
    const pages = React.useMemo(() => waiting ? [] : heroPages(list, data?.Page?.media as AL_BaseAnime[] | undefined), [waiting, list, data])
    const [index, setIndex] = React.useState(0)
    const [width, setWidth] = React.useState(window.width)
    // where the hero starts in Home's content (below the Classic head it is not 0)
    const [offset, setOffset] = React.useState(0)
    // under floating head buttons the hero runs behind the status bar and leaves their row free
    const topPad = top ? pageTop(insets.top) + FLOATING_HEAD_ROW : 16
    const height = Math.max(topPad + 236, Math.round(window.height * (top ? 0.42 : 0.34)))
    // the list can get shorter while a later page is in view
    const shown = Math.min(index, Math.max(0, pages.length - 1))
    const current = pages[shown]
    const color = coverColor ? current?.media.coverImage?.color ?? null : null

    const setColor = useSetAtom(homeHeroColorAtom)
    React.useEffect(() => { setColor(color) }, [color, setColor])
    React.useEffect(() => () => setColor(null), [setColor])

    // the pages change their width with the window (turning, split screen): the page in view stays in view
    const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null)
    const shownIndex = React.useRef(shown)
    React.useLayoutEffect(() => { shownIndex.current = shown }, [shown])
    React.useEffect(() => { scroll.current?.scrollTo({ x: shownIndex.current * width, animated: false }) }, [width])

    // nothing to show and nothing on its way (AniList unreachable, or an empty answer): no skeleton that never ends
    if (!current && !waiting && (isError || data)) {
        return (
            <View style={{ paddingTop: topPad }} className="px-5 pb-2">
                {isError && !quietError && (
                    <View className="rounded-surface bg-sm-surface p-5">
                        <Text accessibilityRole="alert" className="text-sm-text-muted">{t("This section could not load. AniList may be busy or unreachable.", "Dieser Bereich konnte nicht geladen werden. AniList ist vielleicht ausgelastet oder nicht erreichbar.")}</Text>
                        <View className="-mx-2 mt-2 items-start">
                            <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void refetch()} />
                        </View>
                    </View>
                )}
            </View>
        )
    }

    if (!current) {
        return (
            <View accessibilityLabel={t("Loading", "Wird geladen")} accessibilityState={{ busy: true }} style={{ height }} className="justify-end bg-sm-surface px-5 pb-9">
                <View className="h-7 w-3/5 rounded-ui bg-sm-surface-raised" />
                <View className="mt-3 h-3.5 w-2/5 rounded-full bg-sm-surface-raised" />
                <View className="mt-4 h-12 w-52 rounded-full bg-sm-surface-raised" />
            </View>
        )
    }
    const light = palette.mode === "light"
    // the fade ends in the ground right below the hero: Home's accent tint at that depth (the screen glow is clear there)
    const ground = glowGround(tinted ? homeTintAlpha(offset + height) : 0, palette)
    // below the Classic head the picture also starts in the page's ground there (O1): the tint, and with glass the screen's light
    const above = glowGround(tinted ? homeTintAlpha(offset) : 0, palette)
    const lit = glass.on ? glowAlphaAt(offset / Math.max(1, window.height) * 100, light) : 0
    const tone = glowStops(palette.js.smAccent, color, light).tone
    const head = heroHeadFade(above.map((v, i) => Math.round(v + (tone[i] - v) * lit)))
    const fade = top ? heroFade(ground, light, height) : `${head}, ${heroFade(ground, light, height)}`
    return (
        <View style={{ height }} onLayout={event => {
            setWidth(event.nativeEvent.layout.width)
            setOffset(event.nativeEvent.layout.y)
        }}>
            <ScrollView ref={scroll} horizontal pagingEnabled showsHorizontalScrollIndicator={false} disableIntervalMomentum
                onMomentumScrollEnd={event => setIndex(Math.round(event.nativeEvent.contentOffset.x / Math.max(1, width)))}>
                {pages.map((page, i) => (
                    <HeroSlide key={page.media.id} page={page} width={width} height={height} topPad={topPad}
                        fade={fade} watchHistory={watchHistory} scrolled={top ? scrolled : null}
                        near={Math.abs(i - shown) <= 1} position={`${i + 1} / ${pages.length}`} />
                ))}
            </ScrollView>
            {pages.length > 1 && (
                <View pointerEvents="none" className="absolute bottom-3 left-0 right-0 flex-row items-center justify-center gap-1.5"
                    accessibilityLabel={t(`Page ${shown + 1} of ${pages.length}`, `Seite ${shown + 1} von ${pages.length}`)}>
                    {pages.map((page, i) => (
                        <View key={page.media.id} className={i === shown ? "h-1.5 w-5 rounded-full bg-sm-text" : "h-1.5 w-1.5 rounded-full bg-sm-text-muted opacity-50"} />
                    ))}
                </View>
            )}
        </View>
    )
}

const NO_EPISODE = {} as Anime_Episode

/** One line of the hero's words; under the floating head it fades before it passes behind the round buttons */
function HeroLine({ scrolled, headEnd, children }: { scrolled: SharedValue<number> | null, headEnd: number, children: React.ReactNode }) {
    // until it is measured it stands below everything, so it is visible
    const top = useSharedValue(Number.MAX_SAFE_INTEGER)
    const style = useAnimatedStyle(() => ({ opacity: scrolled ? heroWordsOpacity(scrolled.value, top.value, headEnd) : 1 }), [scrolled, headEnd])
    return <Animated.View style={style} onLayout={event => top.set(event.nativeEvent.layout.y)}>{children}</Animated.View>
}

function HeroSlide({ page, width, height, topPad, fade, near, position, watchHistory, scrolled }: {
    page: HeroPage, width: number, height: number, topPad: number, fade: string, near: boolean, position: string
    watchHistory: Continuity_WatchHistory | undefined, scrolled: SharedValue<number> | null
}) {
    const t = useTr()
    const router = useRouter()
    const { setPlayNext } = usePlayNext()
    const ts = useThemeSettings()
    const { media } = page
    // R6c: a tall hero (the phone) shows the extraLarge cover's upper part and asks ani.zip nothing; a wide one (a tablet
    // across) ani.zip's Fanart for the page in view and its neighbours, the AniList banner for the rest (hero-fanart.ts)
    const tall = isTallHero({ width, height })
    const backdrop = useHeroBackdrop(media, near && !tall ? "ask" : "skip")
    const picture = heroPictureOf(media, { width, height }, backdrop)
    // Kritik 9: always a sharp picture. With spoiler pictures hidden the scene picture gives way to the cover (key art, no
    // spoiler) instead of a blurred colour fog; the cover shows its upper part (faces, logo)
    const hideScene = !!ts.hideAnimeSpoilers && !!ts.hideAnimeSpoilerThumbnails
    const cover = media.coverImage?.extraLarge || media.coverImage?.large || ""
    const shown = hideScene ? cover : picture.uri
    const title = media.title?.userPreferred ?? media.title?.romaji ?? ""
    const minutesLeft = page.resume ? getEpisodeMinutesRemaining(watchHistory, media.id, page.resume.episodeNumber) : 0
    const started = !!page.resume && !!getEpisodePercentageComplete(watchHistory, media.id, page.resume.episodeNumber)
    const fresh = useFreshLabel(page.resume ?? NO_EPISODE, started || !page.resume)
    const about = [media.format ? formatLabel(t, media.format) : null, media.seasonYear ? String(media.seasonYear) : null]
    // a title of yours says what is left of its episode, a trending one what it is about
    const facts = (page.kind === "list"
        ? [t(`Episode ${page.episode}`, `Folge ${page.episode}`), minutesLeft ? t(`${minutesLeft} min left`, `noch ${minutesLeft} Min.`) : fresh, ...about]
        : [t("Trending", "Im Trend"), ...about, media.genres?.[0]]).filter((fact): fact is string => !!fact)
    // the episode starts right away, as from its card in Continue watching; one that cannot play opens its series
    const resume = page.resume && !page.resume.isInvalid ? page.resume : null
    const action = resume ? t(`Continue with episode ${page.episode}`, `Weiter mit Folge ${page.episode}`) : t("Open series", "Serie öffnen")
    const onAction = () => resume
        ? resumeHomeEpisode(resume, IN_APP_PLAYER_READY ? setPlayNext : (_id, ready) => ready(), url => router.push(url))
        : router.push(`/entry?id=${media.id}`)

    return (
        <View style={{ width, height, overflow: "hidden" }} accessibilityLabel={`${title}, ${position}`}>
            {!!shown && (
                <Image source={getImageUrl(shown)} recyclingKey={String(media.id)} cachePolicy="memory-disk" contentFit="cover"
                    contentPosition={shown === cover || picture.top ? "top" : "center"}
                    transition={{ duration: 280, effect: "cross-dissolve" }}
                    style={{ position: "absolute", inset: 0 }} accessibilityIgnoresInvertColors />
            )}
            <View pointerEvents="none" style={{ position: "absolute", inset: 0, experimental_backgroundImage: fade }} />
            <View className="flex-1 justify-end px-5 pb-9" style={{ paddingTop: topPad }}>
                <HeroLine scrolled={scrolled} headEnd={topPad}>
                    <Text accessibilityRole="header" numberOfLines={2} className="text-[30px] font-bold leading-[35px] tracking-[-0.9px] text-sm-text">{title}</Text>
                </HeroLine>
                <HeroLine scrolled={scrolled} headEnd={topPad}>
                    <View className="mt-2 flex-row flex-wrap items-center">
                        {facts.map((fact, i) => (
                            <React.Fragment key={`${i}-${fact}`}>
                                {i > 0 && <View className="mx-2 h-3 w-px bg-sm-line-strong" />}
                                <Text numberOfLines={1} className={i === 0 ? "text-[13px] font-semibold text-sm-text" : "text-[13px] text-sm-text-muted"}>{fact}</Text>
                            </React.Fragment>
                        ))}
                    </View>
                </HeroLine>
                <HeroLine scrolled={scrolled} headEnd={topPad}>
                    <Button size="lg" wrapperClassName="mt-4 self-start" className="rounded-full px-7"
                        accessibilityLabel={`${action}: ${title}`} onPress={onAction}>{action}</Button>
                </HeroLine>
            </View>
        </View>
    )
}
