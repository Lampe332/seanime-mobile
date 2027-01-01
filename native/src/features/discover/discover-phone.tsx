import { PluginWebviewSlot } from "@/features/plugin/plugin-webview"
import { PhoneScreen } from "@/components/shared/phone-screen"
import { PageFocusContext } from "@/components/ui/core/page-focus"
import { PagePart, PageParts, PartsBaseContext } from "@/components/ui/core/page-parts"
import { whenPagesQuiet } from "@/components/ui/core/page-transition"
import { cn } from "@/components/ui/core/styling"
import { Tabs } from "@/components/ui/tabs/tabs"
import { useTr } from "@/lib/language/app-language"
import { DISTANCE, swapTiming } from "@/lib/theme/motion"
import { useClock } from "@/lib/helpers/use-clock"
import { useRouter } from "@/lib/nav/navigation"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { useServerStatus } from "@/state/use-server-status"
import { discoverSeasons, type DiscoverTab, pickDiscoverTab, scheduleAllAnimeHref } from "@/features/discover/logic/discover-phone"
import { discordPageTypeAtom } from "@/features/discover/logic/discover.atoms"
import { tabPaneProps } from "@/features/extensions/extensions-phone-marketplace"
import { useLocalSearchParams } from "expo-router"
import { useAtom } from "jotai"
import React from "react"
import { View } from "react-native"
import { discoverLook } from "@/features/discover/logic/discover-look"
import { EntryScrollProvider, useEntryScrollSignal } from "@/features/entry/episode-list/windowed-rows"
import { usePart } from "@/lib/theme/use-ui-settings"
import { type RowRefreshes, RowRefreshContext } from "@/features/discover/discover-row-data"
import { seasonTitle, AnimeTab } from "@/features/discover/discover-anime-tab"
import { DiscoverLookContext } from "@/features/discover/discover-look-context"
import { MangaTab } from "@/features/discover/discover-manga-tab"
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"


/*
 * The Discover tab: "What should I watch or read next?" A swipeable spotlight of what is trending, a line to today's
 * schedule, then rows of covers that each lead to Search; trending manga by country.
 *
 * The plugin slot sits under the tabs. Rows load at once; the tab stays mounted, so Back from an entry page lands
 * where it was left.
 */
/** after the shown tab came in, before the next one is built ahead */
const TAB_AHEAD_MS = 1500
/** the order of the hidden tab among the page's parts (PagePart): after the shown tab's rows */
const HIDDEN_TAB_PART = 10

export function DiscoverPhone() {
    const t = useTr()
    const serverStatus = useServerStatus()
    const mangaEnabled = !!serverStatus?.settings?.library?.enableManga
    const { isTablet, rail } = useTabletLayout()
    const [pageType, setPageType] = useAtom(discordPageTypeAtom)
    const { type: urlType, at: urlAt } = useLocalSearchParams<{ type?: string, at?: string }>()
    // A link with ?type= (My lists, Manga: "/discover?type=manga") picks the tab when it arrives, in its first frame, so the
    // other tab is neither shown nor loaded; tapping a tab changes it afterwards. `at` tells a second link to the same tab apart.
    const link = urlType ? `${urlType}#${urlAt ?? ""}` : undefined
    const [seenLink, setSeenLink] = React.useState<string | undefined>(undefined)
    const [linkTab, setLinkTab] = React.useState<string | undefined>(undefined)
    if (link !== seenLink) {
        setSeenLink(link)
        if (urlType && urlType !== "schedule") setLinkTab(urlType)
    }
    // there is no Schedule tab: an old "?type=schedule" link opens the schedule on "All anime", once per link
    const router = useRouter()
    const scheduleLink = urlType === "schedule" ? urlAt ?? "" : undefined
    const openedLink = React.useRef<string | undefined>(undefined)
    React.useEffect(() => {
        if (scheduleLink === undefined || openedLink.current === scheduleLink) return
        openedLink.current = scheduleLink
        router.push(scheduleAllAnimeHref(Date.now()))
    }, [scheduleLink, router])
    const tab = pickDiscoverTab(linkTab ?? pageType, mangaEnabled)
    const [rows] = React.useState<Record<DiscoverTab, RowRefreshes>>(() => ({ anime: new Set(), manga: new Set() }))
    const selectTab = (value: string) => {
        setLinkTab(undefined)
        setPageType(value as DiscoverTab)
    }
    // the tabs seen so far stay mounted: coming back to one shows it at once instead of building it anew (S22: 23–25 % janky
    // frames on every switch); one left behind is hidden but keeps its native views (tabPaneProps: out of the flow,
    // see-through, untouchable, hidden from screen readers), so the scroll height is the shown tab's
    const [visited, setVisited] = React.useState<ReadonlySet<DiscoverTab>>(() => new Set([tab]))
    if (!visited.has(tab)) setVisited(new Set([...visited, tab]))
    // the tab the screen opens on comes with the screen, without a fade of its own over the whole new tree (S22: 27 %)
    const [firstTab] = React.useState(tab)
    const offset = React.useRef(0)
    const scrollSignal = useEntryScrollSignal()
    const onOffset = React.useCallback((y: number) => {
        offset.current = y
        scrollSignal.emit()
    }, [scrollSignal])
    const part = usePart("discover")
    const look = React.useMemo(() => discoverLook(part), [part])
    const now = useClock()
    const { current } = React.useMemo(() => discoverSeasons(new Date(now)), [now])
    const facts = tab === "manga" ? t("Trending manga, manhwa and manhua", "Angesagte Manga, Manhwa und Manhua") : seasonTitle(t, "season", current)

    const tabs = [
        { value: "anime", label: t("Anime", "Anime") },
        ...(mangaEnabled ? [{ value: "manga", label: t("Manga", "Manga") }] : []),
    ]
    // a tab not seen yet is built ahead, hidden, one at a time while the page is in front and idle: the first switch to it
    // only fades it in (S22: 7 frames over 50 ms on a first switch); never under a finger or a scroll (whenPagesQuiet)
    const inFront = React.useContext(PageFocusContext)
    const ahead = tabs.map(item => item.value as DiscoverTab).find(value => !visited.has(value))
    React.useEffect(() => {
        if (!inFront || !ahead) return
        let cancel: (() => void) | undefined
        const timer = setTimeout(() => {
            cancel = whenPagesQuiet(() => setVisited(prev => new Set([...prev, ahead])))
        }, TAB_AHEAD_MS)
        return () => {
            clearTimeout(timer)
            cancel?.()
        }
    }, [inFront, ahead])

    return (
        // The magnifier sits in the head, on the Manga tab for manga. No calendar button: the Anime tab's schedule
        // line leads there
        <PhoneScreen title={t("Discover", "Entdecken")} subtitle={facts}
            onRefresh={() => Promise.all([...rows[tab]].map(refresh => refresh()))}
            search={tab === "manga" ? "/search?type=manga" : "/search"} onOffset={onOffset}>
            <DiscoverLookContext.Provider value={look}>
            <View className={cn(rail && "w-full max-w-[416px]")}>
                <Tabs variant="segment" value={tab} onValueChange={selectTab} items={tabs} />
            </View>
            <PluginWebviewSlot slot="after-discover-screen-header" />
            {/* A new tab rises in instead of swapping in one frame (useSwap); a visited tab stays built, only hidden. One
                wrapper without padding: the hidden panes (absolute, left/right 0) get the visible one's width */}
            <PageParts offset={offset}><View>
                {visited.has("anime") && <DiscoverTabPane active={tab === "anime"} scroll={scrollSignal} instant={firstTab === "anime"} isTablet={isTablet}><RowRefreshContext value={rows.anime}><AnimeTab /></RowRefreshContext></DiscoverTabPane>}
                {visited.has("manga") && <DiscoverTabPane active={tab === "manga"} scroll={scrollSignal} instant={firstTab === "manga"} isTablet={isTablet}><RowRefreshContext value={rows.manga}><MangaTab /></RowRefreshContext></DiscoverTabPane>}
            </View></PageParts>
            </DiscoverLookContext.Provider>
        </PhoneScreen>
    )
}

function DiscoverTabPane({ active, scroll, instant = false, isTablet, children }: { active: boolean, scroll: ReturnType<typeof useEntryScrollSignal>, instant?: boolean, isTablet: boolean, children: React.ReactNode }) {
    const reduceMotion = useReducedMotion()
    const still = reduceMotion || (instant && active)
    const opacity = useSharedValue(still ? 1 : 0)
    const shift = useSharedValue(still ? 0 : DISTANCE.swap)
    const skip = React.useRef(still)
    // set when the tab is picked, during render: the layer is there in the fade's first frame
    const [fading, setFading] = React.useState(() => active && !still)
    // a pane built in this frame fades without the layer: drawing the whole new tree into a texture first cost the frame
    const [fresh, setFresh] = React.useState(true)
    const [wasActive, setWasActive] = React.useState(active)
    if (active !== wasActive) {
        setWasActive(active)
        setFading(active)
        setFresh(false)
    }
    const layered = fading && active && !reduceMotion && !fresh

    React.useEffect(() => {
        if (skip.current) {
            skip.current = false
            if (active) return
        }
        if (!active || reduceMotion) {
            opacity.set(reduceMotion ? 1 : 0)
            shift.set(reduceMotion ? 0 : DISTANCE.swap)
            return
        }
        const { duration, ease } = swapTiming(isTablet)
        const timing = { duration, easing: Easing.bezier(...ease) }
        shift.set(withTiming(0, timing))
        opacity.set(withTiming(1, timing, finished => {
            if (finished) scheduleOnRN(setFading, false)
        }))
    }, [active, isTablet, reduceMotion, opacity, shift])

    // the animated opacity would win over the hidden pane's static 0 (reduced motion keeps it at 1): hidden is 0 here too
    const style = useAnimatedStyle(() => active
        ? { opacity: opacity.get(), transform: [{ translateY: shift.get() }] }
        : { opacity: 0, transform: [{ translateY: 0 }] })
    const { style: paneStyle, ...paneProps } = { style: undefined, ...tabPaneProps(active) }
    return <Animated.View renderToHardwareTextureAndroid={layered} {...paneProps} style={[paneStyle, style]}>
        <PartsBaseContext.Provider value={active ? 0 : HIDDEN_TAB_PART}>
            <PagePart order={0} shown={active}><View className="gap-6">
                {/* the page's scrolling is the shown tab's: a hidden one builds no rows from it (near-rows.tsx) */}
                <EntryScrollProvider value={active ? scroll : null}><PaneContent active={active}>{children}</PaneContent></EntryScrollProvider>
            </View></PagePart>
        </PartsBaseContext.Provider>
    </Animated.View>
}

/**
 * A hidden tab keeps what it last showed: a render of Discover (the subtitle, the schedule's pages, a tab switch) does not
 * rebuild the tabs behind the current one; picking a tab again renders it with what is current then.
 */
const PaneContent = React.memo(function PaneContent({ children }: { active: boolean, children: React.ReactNode }) {
    return children
}, (_prev, next) => !next.active)
