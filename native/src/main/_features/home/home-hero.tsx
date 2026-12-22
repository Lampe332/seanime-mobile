import type { AL_BaseAnime, Anime_Episode } from "@/api/generated/types"
import { useAnilistListAnime } from "@/api/hooks/anilist.hooks"
import { FLOATING_HEAD_ROW } from "@/components/shared/page-head"
import { pageTop } from "@/components/shared/page-top"
import { Button } from "@/components/ui/button/button"
import { ScreenGlow } from "@/components/ui/glass/screen-glow"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { useRouter } from "@/lib/navigation"
import { getImageUrl } from "@/lib/server/assets"
import { usePalette } from "@/lib/theme/appearance"
import { glowGround } from "@/lib/theme/palette"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { usePart } from "@/lib/theme/use-ui-settings"
import { useHeroBackdrop } from "@/main/discover/_lib/hero-fanart"
import { heroPictureOf, isTallHero } from "@/lib/helpers/media-images"
import { Image } from "expo-image"
import { atom, useAtomValue, useSetAtom } from "jotai"
import React from "react"
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { type HeroPage, heroFade, heroPages, homeHeadSlots, homeTintAlpha } from "./home-hero-model"

/*
 * 4.6.0 package 10a, part "home-header" New (template 2 home): a hero carousel at the top of Home, up to 5 pages you swipe
 * through, each the title's picture fading into the page with its name, a short line about it and one button that opens
 * its anime page. Part "cover-color" New tints the hero and the screen's glass light with the title's AniList cover colour.
 */

/** The cover colour of the hero page in view (null without the hero or with part "cover-color" Classic) */
const homeHeroColorAtom = atom<string | null>(null)

/** Home's screen light (package 5): the accent, with the hero page's cover colour while the hero shows one */
export function HomeGlow() {
    return <ScreenGlow color={useAtomValue(homeHeroColorAtom)} />
}

/** The switch point of part "home-header" (homeHeadSlots): the page head as it was, or the hero */
export function HomeHead({ pageHead, floatingHead, tinted, list }: { pageHead: React.ReactNode, floatingHead: boolean, tinted: boolean, list?: Anime_Episode[] }) {
    const slots = homeHeadSlots(usePart("home-header"), floatingHead)
    return (
        <>
            {slots.pageHead && pageHead}
            {slots.hero !== "none" && <HomeHero list={list} top={slots.hero === "top"} tinted={tinted} />}
        </>
    )
}

function HomeHero({ list, top, tinted }: { list?: Anime_Episode[], top: boolean, tinted: boolean }) {
    const t = useTr()
    const window = useWindowDimensions()
    const insets = useSafeAreaInsets()
    const palette = usePalette()
    const coverColor = usePart("cover-color") === "new"
    const { data, isError, refetch } = useAnilistListAnime({ page: 1, perPage: 20, sort: ["TRENDING_DESC"] }, true)
    const pages = React.useMemo(() => heroPages(list, data?.Page?.media as AL_BaseAnime[] | undefined), [list, data])
    const [index, setIndex] = React.useState(0)
    const [width, setWidth] = React.useState(window.width)
    // where the hero starts in Home's content (below the Classic head it is not 0)
    const [offset, setOffset] = React.useState(0)
    // under floating head buttons the hero runs behind the status bar and leaves their row free
    const topPad = top ? pageTop(insets.top) + FLOATING_HEAD_ROW : 16
    const height = Math.max(topPad + 236, Math.round(window.height * (top ? 0.42 : 0.34)))
    const current = pages[Math.min(index, Math.max(0, pages.length - 1))]
    const color = coverColor ? current?.media.coverImage?.color ?? null : null

    const setColor = useSetAtom(homeHeroColorAtom)
    React.useEffect(() => { setColor(color) }, [color, setColor])
    React.useEffect(() => () => setColor(null), [setColor])

    // the pages change their width with the window (turning, split screen): the page in view stays in view
    const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null)
    const shownIndex = React.useRef(index)
    React.useLayoutEffect(() => { shownIndex.current = index }, [index])
    React.useEffect(() => { scroll.current?.scrollTo({ x: shownIndex.current * width, animated: false }) }, [width])

    // nothing to show and nothing on its way (AniList unreachable, or an empty answer): no skeleton that never ends
    if (!current && (isError || data)) {
        return (
            <View style={{ paddingTop: topPad }} className="px-5 pb-2">
                {isError && (
                    <View className="rounded-surface bg-sm-surface p-5">
                        <Text accessibilityRole="alert" className="text-sm-text-muted">{t("This section could not load. AniList may be busy or unreachable.", "Dieser Bereich konnte nicht geladen werden. AniList ist vielleicht ausgelastet oder nicht erreichbar.")}</Text>
                        <Pressable accessibilityRole="button" onPress={() => void refetch()} className="mt-2 min-h-12 justify-center self-start">
                            <Text className="text-sm font-semibold text-sm-accent">{t("Try again", "Erneut versuchen")}</Text>
                        </Pressable>
                    </View>
                )}
            </View>
        )
    }

    if (!current) {
        return <View accessibilityLabel={t("Loading", "Wird geladen")} accessibilityState={{ busy: true }} style={{ height }} className="bg-sm-surface" />
    }
    const light = palette.mode === "light"
    // the fade ends in the ground right below the hero: Home's accent tint at that depth (the screen glow is clear there)
    const ground = glowGround(tinted ? homeTintAlpha(offset + height) : 0, palette)
    const fade = heroFade(ground, light, height)
    return (
        <View style={{ height }} onLayout={event => {
            setWidth(event.nativeEvent.layout.width)
            setOffset(event.nativeEvent.layout.y)
        }}>
            <ScrollView ref={scroll} horizontal pagingEnabled showsHorizontalScrollIndicator={false} disableIntervalMomentum
                onMomentumScrollEnd={event => setIndex(Math.round(event.nativeEvent.contentOffset.x / Math.max(1, width)))}>
                {pages.map((page, i) => (
                    <HeroSlide key={page.media.id} page={page} width={width} height={height} topPad={topPad}
                        fade={fade}
                        near={Math.abs(i - index) <= 1} position={`${i + 1} / ${pages.length}`} />
                ))}
            </ScrollView>
            {pages.length > 1 && (
                <View pointerEvents="none" className="absolute bottom-3 left-0 right-0 flex-row items-center justify-center gap-1.5"
                    accessibilityLabel={t(`Page ${index + 1} of ${pages.length}`, `Seite ${index + 1} von ${pages.length}`)}>
                    {pages.map((page, i) => (
                        <View key={page.media.id} className={i === index ? "h-1.5 w-5 rounded-full bg-sm-text" : "h-1.5 w-1.5 rounded-full bg-sm-text-muted opacity-50"} />
                    ))}
                </View>
            )}
        </View>
    )
}

const FORMATS: Record<string, string> = { TV: "TV", TV_SHORT: "TV Short", MOVIE: "Movie", SPECIAL: "Special", OVA: "OVA", ONA: "ONA", MUSIC: "Music" }

function HeroSlide({ page, width, height, topPad, fade, near, position }: {
    page: HeroPage, width: number, height: number, topPad: number, fade: string, near: boolean, position: string
}) {
    const t = useTr()
    const router = useRouter()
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
    const lead = page.kind === "list" ? t(`Episode ${page.episode}`, `Folge ${page.episode}`) : t("Trending", "Im Trend")
    const facts = [lead, media.format ? FORMATS[media.format] ?? media.format : null, media.seasonYear ? String(media.seasonYear) : null, media.genres?.[0]]
        .filter((fact): fact is string => !!fact)
    const action = page.kind === "list" ? t(`Go to episode ${page.episode}`, `Weiter bei Folge ${page.episode}`) : t("Open series", "Serie öffnen")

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
                <Text accessibilityRole="header" numberOfLines={2} className="text-[30px] font-bold leading-[35px] tracking-[-0.9px] text-sm-text">{title}</Text>
                <View className="mt-2 flex-row flex-wrap items-center">
                    {facts.map((fact, i) => (
                        <React.Fragment key={`${i}-${fact}`}>
                            {i > 0 && <View className="mx-2 h-3 w-px bg-sm-line-strong" />}
                            <Text numberOfLines={1} className={i === 0 ? "text-[13px] font-semibold text-sm-text" : "text-[13px] text-sm-text-muted"}>{fact}</Text>
                        </React.Fragment>
                    ))}
                </View>
                <Button size="lg" wrapperClassName="mt-4 self-start" className="rounded-full px-7"
                    accessibilityLabel={`${action}: ${title}`} onPress={() => router.push(`/entry?id=${media.id}`)}>{action}</Button>
            </View>
        </View>
    )
}
