import { cn } from "@/components/ui/core/styling"
import { Heading, Muted } from "@/components/ui/text/text"
import { useNavBarHeight } from "@/components/navigation/app-navigation"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { accentGlow, type GlowStop } from "@/lib/theme/palette"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { player_boxSlotAtom, player_nowAtom } from "@/main/_features/player/player-box"
import { type MiniFrame, miniFrame, miniPlayerShown, pageBottomPad } from "@/main/_features/player/player-chrome"
import { player_miniAtom } from "@/main/_features/player/player.atoms"
import { type TourScrollHost, TourScrollContext } from "@/main/_features/tour/tour-targets"
import { PluginTrayButton } from "@/main/_features/plugin/plugin-tray"
import { useAtomValue } from "jotai"
import React from "react"
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated"
import { RefreshControl, ScrollView, useWindowDimensions, View } from "react-native"
import { navPillScrolled, useNavPillShown } from "@/lib/nav/nav-pill"
import { useNavPillReport, useOnFreshOpen } from "@/lib/nav/fresh-open"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { SearchHeadAction } from "@/main/_features/home/home-mobile-header"
import { usePageHead } from "./floating-head"
import { HEAD_ACTIONS_STYLE } from "./page-head"
import { pageTop } from "./page-top"

/*
 * Tablet (rail): 2.0.33 lays the phone tabs out over the whole width beside the rail with the phone's 1rem sides (measured
 * on the Pixel Tablet, 09.11.: every title and block starts 16dp right of the rail and ends 16dp before the edge; the 72rem
 * cap of [data-phone-screen] never centred them).
 */
export const TABLET_PAGE_GUTTER = 16
const PHONE_PAGE_GLOW: GlowStop[] = [[0.16, 0], [0.11, 56], [0.055, 261], [0.01, 476]]

/** The phone pages' accent glow (568dp, none with AMOLED black); renders the caller again when the palette changes */
export function usePhonePageTint() {
    return accentGlow(PHONE_PAGE_GLOW, 568, usePalette())
}

/*
 * The top of every page (page-top.ts): Nick 10.11. dropped 2.0.32's empty 3.5rem navbar over the phone tabs (and the
 * tablet's 1.25rem), so each page starts right under the safe-area inset plus one small gap.
 */
export function usePageTop() {
    const { rail } = useTabletLayout()
    return pageTop(useSafeAreaInsets().top, rail)
}

/** The phone's plugin tray (PluginSidebarTray, once in the empty navbar) joins the head's actions; nothing without plugins. */
export function PhoneHeadTray() {
    const { rail } = useTabletLayout()
    return rail ? null : <PluginTrayButton variant="bar" />
}

/** The mini player's frame while it shows (player-screen.tsx places it the same way), else null */
export function useMiniPlayerFrame(): MiniFrame | null {
    const insets = useSafeAreaInsets()
    const navBar = useNavBarHeight()
    const { rail } = useTabletLayout()
    const { width } = useWindowDimensions()
    const now = useAtomValue(player_nowAtom)
    const slot = useAtomValue(player_boxSlotAtom)
    const small = useAtomValue(player_miniAtom)
    return miniPlayerShown(small, now, slot?.owner) ? miniFrame({ width, rail, navBar, insets }) : null
}

/** Stresstest 6 (R21a): the floating pill's scrim reaches above the pill, so a page's end keeps this much more room there */
export const PILL_END_ROOM = 16

/** A page's room under its content (`base`), raised above the mini player while that shows (player-chrome pageBottomPad) */
export function usePageBottomPad(base: number): number {
    const pill = useNavPillShown()
    return pageBottomPad(base + (pill ? PILL_END_ROOM : 0), useMiniPlayerFrame())
}

/**
 * Pull to refresh for a page's scroll view (its `refreshControl`; undefined without `onRefresh`): the spinner in the
 * accent colour under the page's top inset, until the promise settles. A second pull while it runs does nothing.
 */
export function usePullRefresh(onRefresh: (() => Promise<unknown>) | undefined, top: number) {
    const colors = useThemeColors()
    const [refreshing, setRefreshing] = React.useState(false)
    if (!onRefresh) return undefined
    const pull = () => {
        if (refreshing) return
        setRefreshing(true)
        void onRefresh().catch(() => undefined).finally(() => setRefreshing(false))
    }
    return <RefreshControl refreshing={refreshing} onRefresh={pull} progressViewOffset={top} colors={[colors.smAccent]}
        progressBackgroundColor={colors.smSurfaceRaised} tintColor={colors.smAccent} />
}

/*
 * The frame of a phone tab (phone-screen.css `[data-phone-screen]`): 16dp side padding, 24dp between blocks, at most
 * 72rem wide, room for the bottom bar under the content, and the page tint of the phone tabs: the brand colour easing
 * out over the top 32rem. On a tablet the shared ground (tablet.css) carries the tint instead, behind rail and page.
 * The head is `.ps-header`: the title (28dp bold) with its facts line under it and the actions on the right.
 * The setup tour can scroll a target of this screen into the middle (the web's `scrollIntoView({ block: "center" })`).
 * With `onRefresh` the page reloads on a pull from the top; the spinner stays until its promise settles.
 * `initialOffset` opens the page at that scroll position (from its first layout, so it never flashes the top); `onOffset`
 * hears every scroll position, so a page that is rebuilt (the settings list after an area) can come back where it was.
 */
/** How far the page scrolls before a fading title (fadeTitle) is gone: it reaches the scroll edge's tail at once */
const TITLE_UNDER_OFFSET = 8

export function PhoneScreen({ title, subtitle, actions, search, children, className, onRefresh, initialOffset, onOffset, fadeTitle }: {
    /** without a title (and actions) the screen has no head, e.g. the content gate */
    title?: string
    subtitle?: string
    actions?: React.ReactNode
    /** the page's search link: the framed Search button after the actions, with New headers its own round glass button */
    search?: string
    children?: React.ReactNode
    className?: string
    onRefresh?: () => Promise<unknown>
    initialOffset?: number
    onOffset?: (y: number) => void
    /** New headers: the title fades out once it scrolls under the floating buttons, so it never shows through their edge as ghost text */
    fadeTitle?: boolean
}) {
    const insets = useSafeAreaInsets()
    const top = usePageTop()
    const barHeight = useNavBarHeight()
    const { rail } = useTabletLayout()
    const { height } = useWindowDimensions()
    const pageTint = usePhonePageTint()
    // the phone bar overlays the page; the tablet rail sits beside it
    const bottom = usePageBottomPad((rail ? 32 : barHeight + 32) + insets.bottom)
    const refreshControl = usePullRefresh(onRefresh, top)
    const scrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null)
    const offset = React.useRef(initialOffset ?? 0)
    // set only when the threshold is crossed, so scrolling re-renders nothing else
    const [titleUnder, setTitleUnder] = React.useState(() => !!fadeTitle && (initialOffset ?? 0) > TITLE_UNDER_OFFSET)
    const titleFade = useAnimatedStyle(() => ({ opacity: withTiming(titleUnder ? 0 : 1, { duration: 160 }) }), [titleUnder])
    const reportPill = useNavPillReport()
    const [startOffset] = React.useState(() => (initialOffset ? { x: 0, y: initialOffset } : undefined))
    const tourScroll = React.useMemo<TourScrollHost>(() => ({
        centre: rect => scrollRef.current?.scrollTo({ y: Math.max(0, offset.current + rect.top + rect.height / 2 - height / 2), animated: false }),
    }), [height])
    // V3: opened anew (not by Back) the page starts at its top, not where the last visit left it
    useOnFreshOpen(() => {
        offset.current = 0
        setTitleUnder(false)
        scrollRef.current?.scrollTo({ y: 0, animated: false })
        onOffset?.(0)
        navPillScrolled(0)
    })
    const classicActions = actions || search ? <>{actions}{!!search && <SearchHeadAction href={search} />}</> : undefined
    // part "headers": Classic is the head below, New the title in the scroll view and the buttons floating over it
    const { head, overlay } = usePageHead({
        title, subtitle, actions, search, tray: true,
        classic: (!!title || !!classicActions) && (
            <View className="flex-row flex-wrap items-center justify-between gap-x-2 pt-1">
                <Heading className="min-w-0 flex-1">{title}</Heading>
                {/* the buttons overhang the title's line, so every head is as tall as the title (page-head.ts) */}
                {classicActions ? <View className={search ? "flex-row items-center" : "-mr-2 flex-row items-center"} style={HEAD_ACTIONS_STYLE}><PhoneHeadTray />{classicActions}</View>
                    : <View style={HEAD_ACTIONS_STYLE}><PhoneHeadTray /></View>}
                {!!subtitle && <Muted className="mt-[3px] w-full">{subtitle}</Muted>}
            </View>
        ),
    })
    return (
        <TourScrollContext value={tourScroll}>
            <ScrollView
                ref={scrollRef}
                className="flex-1"
                contentOffset={startOffset}
                onScroll={event => {
                    offset.current = event.nativeEvent.contentOffset.y
                    onOffset?.(offset.current)
                    reportPill(offset.current)
                    if (fadeTitle) setTitleUnder(offset.current > TITLE_UNDER_OFFSET)
                }}
                // the throttled onScroll can miss where a fling settles; the drag's and the fling's ends report it
                onScrollEndDrag={event => reportPill(event.nativeEvent.contentOffset.y)}
                onMomentumScrollEnd={event => reportPill(event.nativeEvent.contentOffset.y)}
                scrollEventThrottle={64}
                // a tap on a button or a result (the settings search) works while the keyboard is open; a tap on the page closes it
                keyboardShouldPersistTaps="handled"
                refreshControl={refreshControl}
                contentContainerStyle={{
                    // at least a screen tall, so the tint (in dp from the top) never ends at the content edge
                    minHeight: height,
                    paddingTop: top,
                    paddingBottom: bottom,
                    ...(!rail && pageTint ? { backgroundImage: pageTint } : null),
                }}
                contentContainerClassName={cn("w-full gap-6 px-4", !rail && "max-w-[1152px] self-center", className)}
            >
                {fadeTitle && overlay ? <Animated.View style={titleFade}>{head}</Animated.View> : head}
                {children}
            </ScrollView>
            {overlay}
        </TourScrollContext>
    )
}
