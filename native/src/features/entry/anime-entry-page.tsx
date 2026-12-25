import { useLatestFunction } from "@/lib/helpers/debug"
import { ScreenGlow } from "@/components/ui/glass/screen-glow"
import { FloatingBackHead, useFloatingTop } from "@/components/shared/floating-head"
import { HEAD_ACTION_SIZE } from "@/components/shared/page-head"
import { entryBannerAtom, entryBannerShown } from "@/lib/theme/ui-settings"
import { dropPlayNextAtom } from "@/state/playback.atoms"
import { usePart } from "@/lib/theme/use-ui-settings"
import { animeHeadSlots } from "@/features/entry/logic/anime-head"
import { AnimeEntryBanner, AnimeEntryBannerVeil, ClassicTopRow, NewEntryHeader } from "@/features/entry/anime-entry-head"
import { useAnimeDetails } from "@/api/hooks/anilist.hooks"
import { useAnimeEntryData } from "@/api/hooks/anime-entries.hooks"
import { useNavBarHeight } from "@/components/navigation/use-nav-items"
import { Button } from "@/components/ui/button/button"
import { Tabs } from "@/components/ui/tabs/tabs"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { useRouter } from "@/lib/nav/navigation"
import { entryColumnWidth, WIDE_MIN_WIDTH } from "@/lib/device/tablet-ui"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { AnilistMediaEntrySheet } from "@/features/media/anilist-media-entry-sheet"
import { useServerStatus } from "@/state/use-server-status"
import { useStagedCount } from "@/features/entry/logic/staged-count"
import { isMediaServerEntry } from "@/features/entry/logic/media-server-play"
import { isTvmazeId } from "@/core/tvmaze/tvmaze"
import { AnimeEntryPhoneMenu } from "@/features/entry/entry-actions/anime-entry-phone-menu"
import { PluginPageButtons } from "@/features/plugin/plugin-actions"
import { PluginTrayButton } from "@/features/plugin/plugin-tray"
import { PluginWebviewSlot } from "@/features/plugin/plugin-webview"
import { EpisodeSection } from "@/features/entry/episode-list/episode-section"
import { EntryScrollProvider, useEntryScrollSignal } from "@/features/entry/episode-list/windowed-rows"
import { MediaEntryCharactersSection } from "@/features/media/media-entry-characters-section"
import { RelationsRecommendationsSection } from "@/features/entry/relations-recommendations-section"
import { DebridStreamPage } from "@/features/entry/debrid-stream/debrid-stream-page"
import { TorrentSearchPhone } from "@/features/entry/torrent-search/torrent-search-phone"
import { TorrentStreamPage } from "@/features/entry/torrent-stream/torrent-stream-page"
import {
    animeEntryPageViewAtom,
    animeHiddenEntryViewsAtom,
    type AnimeEntryView,
    builtAnimeEntryViews,
    type BuiltAnimeEntryViews,
    getAnimeEntryTabs,
    getAutomaticAnimeEntryView,
    getInitialAnimeEntryView,
    isBuiltInAnimeEntryViewAvailable,
    keptAnimeEntryView,
    NOT_READY_VIEWS,
    shownAnimeEntryView,
    VIEW_BOTTOM_GAP,
} from "@/features/entry/logic/anime-entry-view"
import { OnlinestreamPage } from "@/features/onlinestream/onlinestream-page"
import { playerOnlineAtom } from "@/features/onlinestream/logic/onlinestream-player.atoms"
import { useFocusEffect, useIsFocused, useLocalSearchParams } from "expo-router"
import { usePagePreview } from "@/lib/nav/page-preview"
import { useNavPillReport, useOnFreshOpen } from "@/lib/nav/fresh-open"
import { usePageTrail } from "@/lib/nav/use-page-trail"
import { useAfterPageEnter } from "@/components/shared/cover-flight"
import { usePageBottomPad, usePageTop } from "@/components/shared/phone-screen"
import { useAtom, useAtomValue, useSetAtom, useStore } from "jotai"
import { playRequestAtom, playRequestStep } from "@/features/entry/logic/play-request"
import React from "react"
import { ActivityIndicator, ScrollView, View } from "react-native"
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useReducedMotion, useScrollOffset, useSharedValue } from "react-native-reanimated"
import {
    BoxHostProvider,
    boxScroll,
    boxTouches,
    playerBoxLiveAtom,
    playerBoxSlotAtom,
    PlayerMediaBox,
    useBoxHost,
} from "@/features/player/player-box"
import { boxPageWidth, boxShownScroll, boxVisible } from "@/features/player/logic/player-chrome"
import { playerFullscreenAtom } from "@/features/player/logic/player.atoms"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { pageTint } from "@/features/media/entry-page-tint"
import { EntryHeader } from "@/features/entry/anime-entry-head-classic"
import { AboutAnime } from "@/features/entry/anime-entry-about"
import {
    EntryNotes,
    FromServerChip,
    LockFilesToggle,
    MoreButton,
    NextAiringEpisode,
    SharedByChip,
    SilenceToggle,
} from "@/features/entry/anime-entry-parts"

/*
 * The anime page: cover and title, the progress with Edit, "Episodes & playback", About, the actions (More,
 * notifications, file lock), the source tabs, the next episode's airing, then the chosen source's episodes. Phones stack
 * everything; tablets show a bigger cover, and from 1000dp the header is the left column with the tabs and episodes on
 * the right.
 *
 * Opening the page never starts playback, only "Continue" does. An anime outside the library opens on online streaming
 * when it is on (getAutomaticAnimeEntryView). Characters, relations and recommendations follow the episodes on phones
 * and run across the page under everything on tablets. The plugins' tray and round buttons sit beside More, their pages
 * in the page's slots; plugin episode tabs are not supported yet. An anime of the Nakama host's library shows
 * "Shared by <host>" beside More. The tapped cover flies into the header's (cover-flight.tsx).
 */

/** How often the scrolling page tells the long online list where it is (windowed-rows.tsx) */
const SCROLL_SIGNAL_MS = 50

/** The turn itself and the box's second measuring after it (player-chrome VIEWPORT_REMEASURE_MS) */
const TURN_SETTLE_MS = [80, 550]

/** After a turn the page has settled: the box is no longer brought into view */
const TURN_END_MS = 1500

/** Frames after the page came in (or the tab switched) until the characters, and until the relations follow */
const CHARACTERS_STAGE = 4

const MORE_STAGES = 6

export function AnimeEntryPage() {
    const colors = useThemeColors()
    const palette = usePalette()
    const t = useTr()
    const router = useRouter()
    const serverStatus = useServerStatus()
    // inside Settings → UI's live preview the page shows the preview's anime, keeps its view to itself and takes no player
    const preview = usePagePreview()
    const routeParams = useLocalSearchParams<{ id?: string, tab?: string }>()
    const params: { id?: string, tab?: string } = preview ? { id: preview.params.id } : routeParams
    const mediaId = params.id ? params.id : null
    // a title of TVmaze (negative id): no AniList list, characters, relations or streaming sources yet, only its episodes
    const foreign = !!mediaId && isTvmazeId(Number(mediaId))
    const { data: entry, isLoading, isError, refetch, isFetching } = useAnimeEntryData(mediaId)
    const { data: details, isLoading: detailsLoading } = useAnimeDetails(mediaId)
    const [atomView, setAtomView] = useAtom(animeEntryPageViewAtom)
    const [previewView, setPreviewView] = React.useState<AnimeEntryView>(atomView)
    const storedView = preview ? previewView : atomView
    const setView = preview ? setPreviewView : setAtomView
    const storedHidden = useAtomValue(animeHiddenEntryViewsAtom)
    const bannerOn = useAtomValue(entryBannerAtom)
    const hidden = React.useMemo(() => [...storedHidden, ...NOT_READY_VIEWS], [storedHidden])
    const switchedFor = React.useRef<string | null>(null)
    // the wide tablet's left column, which scrolls on its own
    const columnRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null)
    const scrollSignal = useEntryScrollSignal()
    const episodesY = React.useRef(0)
    const episodesRef = React.useRef<React.ComponentRef<typeof View>>(null)
    const insets = useSafeAreaInsets()
    const top = usePageTop()
    const barHeight = useNavBarHeight()
    const { rail, isTablet, window } = useTabletLayout()
    const pageBottom = usePageBottomPad((rail ? 32 : barHeight + 32) + insets.bottom)
    const wide = isTablet && window.width >= WIDE_MIN_WIDTH
    const [moreOpen, setMoreOpen] = React.useState(false)
    // the head is built anew when the tablet is turned: its open About and the edit sheet are kept here
    const [aboutPicked, setAboutPicked] = React.useState<boolean | null>(null)
    const [editOpen, setEditOpen] = React.useState(false)
    // ...for this anime only: the page stays mounted and the next one starts closed
    const [headFor, setHeadFor] = React.useState(mediaId)
    if (headFor !== mediaId) {
        setHeadFor(mediaId)
        setAboutPicked(null)
        setEditOpen(false)
    }
    // The jump glides down the page instead of cutting, except with reduced motion
    const reduceMotion = useReducedMotion()
    // part "anime-header": its one switch point, Classic head or New head with floating buttons
    const headerNew = usePart("anime-header") === "new"
    const headSlots = animeHeadSlots(headerNew ? "new" : "classic")

    // The page's first view, once per anime: the link's tab, the default source, the automatic view.
    // The page is a tab of the main navigator and stays mounted while another one shows: coming back after leaving it
    // – also through a link with the same anime and tab, like a playlist's next online episode – picks the first view
    // again (every visit starts anew). The hidden page keeps its view until then (shownAnimeEntryView).
    const focused = useIsFocused()
    // the anime page shrinks the floating pill as every other page does
    const reportPill = useNavPillReport()
    // an Animated.ScrollView, its offset drives the player's box on the UI thread (player-box.tsx)
    const { scrollRef, host: boxHost, onScroll: onBoxScroll, onScrollViewLayout, onContentSizeChange, setContent, onContentLayout } =
        useBoxHost({ focused: focused && !preview, topInset: insets.top, onScrollSignal: scrollSignal.emit, onScrollY: reportPill, signalMs: SCROLL_SIGNAL_MS })
    // the right column's own offset for the wide banner (written only by this ScrollView's events, so right when the page shows
    // again); a ScrollView mounted anew (after the loading state) starts at the top without an event
    const pageScroll = useScrollOffset(scrollRef)
    // New: the view switch pins between Back and More once it reaches the buttons' lower edge; the scroll edge
    // fades in as the banner leaves, so nothing reads sharp under the buttons
    const headTop = useFloatingTop()
    const tabsY = useSharedValue(-1)
    // the switch pins where it meets the pinned copy's place (centred in the buttons' row), not once it passed under
    // the row: the hidden inline switch then sits under the pinned one, so no empty band shows under the head
    const tabsLift = useSharedValue(HEAD_ACTION_SIZE)
    const tabsAnchor = React.useRef<React.ComponentRef<typeof View>>(null)
    const measureTabs = () => tabsAnchor.current?.measureInWindow((_x, y, _w, h) => {
        tabsY.set(y + pageScroll.get())
        tabsLift.set(headerNew && h > 0 ? Math.max(0, (HEAD_ACTION_SIZE - h) / 2) : HEAD_ACTION_SIZE)
    })
    const pinnedTabs = useAnimatedStyle(() => {
        const pinned = tabsY.get() > 0 && pageScroll.get() > tabsY.get() - headTop - tabsLift.get()
        return { opacity: pinned ? 1 : 0, transform: [{ translateY: pinned ? 0 : -400 }] }
    })
    // while pinned, the switch in the page steps out, so only one shows (light mode let it read through the edge)
    const inlineTabs = useAnimatedStyle(() => ({
        opacity: tabsY.get() > 0 && pageScroll.get() > tabsY.get() - headTop - tabsLift.get() ? 0 : 1,
    }))
    // once the switch is pinned the edge is full, so nothing above the switch reads through under the clock
    const edgeStyle = useAnimatedStyle(() => ({
        opacity: tabsY.get() > 0 && pageScroll.get() > tabsY.get() - headTop - tabsLift.get() ? 1
            : interpolate(pageScroll.get(), [80, 200], [0, 1], Extrapolation.CLAMP),
    }))
    const scrollShown = !isLoading && !!entry?.media
    React.useEffect(() => {
        if (!scrollShown) pageScroll.set(0)
    }, [scrollShown, pageScroll])
    const [left, setLeft] = React.useState(false)
    const ready = !isLoading && !!mediaId && !!serverStatus?.settings
    // this anime's online stream still plays (box or mini player): coming back opens the online view, so its box
    // takes the player again (player-box.tsx)
    const onlineMediaId = useAtomValue(playerOnlineAtom)?.params.mediaId
    const backToOnline = !params.tab && !!mediaId && String(onlineMediaId ?? "") === mediaId && !hidden.includes("onlinestream")
    // the tab picked last on this anime stays when the page shows again (Back from the settings), unless a link names one
    const [kept, setKept] = React.useState<{ mediaId: string, view: AnimeEntryView } | null>(null)
    const firstView = (): AnimeEntryView => backToOnline ? "onlinestream"
        : keptAnimeEntryView(kept, mediaId, !!params.tab, view => isBuiltInAnimeEntryViewAvailable(view, serverStatus, hidden))
            ?? getInitialAnimeEntryView({ entry, serverStatus, hidden, tab: params.tab })
    const startView = focused && left && ready ? firstView() : null
    const view = shownAnimeEntryView(storedView, focused, left, startView)
    React.useEffect(() => {
        if (!focused || !ready) return
        if (switchedFor.current === mediaId) return
        switchedFor.current = mediaId
        setView(backToOnline ? "onlinestream"
            : keptAnimeEntryView(kept, mediaId, !!params.tab, view => isBuiltInAnimeEntryViewAvailable(view, serverStatus, hidden))
                ?? getInitialAnimeEntryView({ entry, serverStatus, hidden, tab: params.tab }))
        setLeft(false)
    }, [focused, entry, ready, mediaId, serverStatus, hidden, params.tab, setView, backToOnline, kept])
    const pickView = (next: AnimeEntryView) => {
        setView(next)
        if (mediaId) setKept({ mediaId, view: next })
        setLeft(false)
    }

    // A tab hidden while it is open gives way to the page's usual one
    React.useEffect(() => {
        if (hidden.includes(storedView)) setView(getAutomaticAnimeEntryView(entry, serverStatus, hidden))
    }, [storedView, hidden, entry, serverStatus, setView])

    // An anime opened from this page (relations, recommendations) takes over the same page; Back goes back through them
    const { trail, trailBack } = usePageTrail(mediaId)
    // New: the episodes' top lands right under the floating row (measured on screen), so the source starts 12dp below it
    const contentTop = top + (rail ? 16 : 0) + (headSlots.fresh && !foreign ? headSlots.topRoom : 0)
    const toEpisodes = useLatestFunction((animated: boolean) => headSlots.fresh && !foreign && !wide
        // both measured in one go: the page may still rise in (page-transition.tsx) or scroll
        ? boxHost.content()?.measureInWindow((_cx, contentY) => episodesRef.current?.measureInWindow((_x, y) =>
            scrollRef.current?.scrollTo({ y: Math.max(0, contentTop + y - contentY - headTop - HEAD_ACTION_SIZE), animated })))
        : scrollRef.current?.scrollTo({ y: Math.max(0, boxHost.contentOffset().y + episodesY.current - 16), animated }))
    // this anime's stream plays on: opened from the mini player, the page starts at the box with the picture, not at the top
    const playsHere = !!mediaId && String(onlineMediaId ?? "") === mediaId && !hidden.includes("onlinestream")
    const [boxVisit, setBoxVisit] = React.useState(0)
    const startScroll = useLatestFunction(() => {
        columnRef.current?.scrollTo({ y: 0, animated: false })
        if (playsHere && (!params.tab || params.tab === "onlinestream")) {
            setBoxVisit(visit => visit + 1)
            return
        }
        setBoxVisit(0)
        pageScroll.set(0)
        scrollRef.current?.scrollTo({ y: 0, animated: false })
    })
    React.useLayoutEffect(() => {
        if (!boxVisit || !scrollShown) return
        // before the page is drawn, and again once the head above has its height
        toEpisodes(false)
        const timer = setTimeout(() => toEpisodes(false), 250)
        return () => clearTimeout(timer)
    }, [boxVisit, scrollShown, toEpisodes])
    // leaving the full screen the player itself brings its box into view once the turn is over (player-screen showMovedBox)
    // turned without full screen, what stands above the box gets another height: a box that was on screen comes back into view
    const store = useStore()
    const turnedWidth = React.useRef(window.width)
    // read when it runs: the safe area may follow the new width a render later, and must not end what the turn began
    const topInset = React.useRef(insets.top)
    React.useEffect(() => {
        topInset.current = insets.top
    }, [insets.top])
    const onTurn = React.useEffectEvent(() => {
        if (turnedWidth.current === window.width) return
        turnedWidth.current = window.width
        const playing = () => store.get(playerBoxLiveAtom) && !store.get(playerFullscreenAtom) ? store.get(playerBoxSlotAtom) : null
        const now = playing()
        // the box is measured with the turn itself (player-box.tsx): mostly it already has its new place here
        const seen = !!now && (now.pageWidth === window.width ? now.seenBeforeTurn : boxVisible(now.geometry, boxScroll.get()))
        if (!focused || !seen) return
        const pageWidth = boxPageWidth(window.width, window.height)
        const touches = boxTouches.get()
        const show = () => {
            const slot = playing()
            if (!slot || slot.pageWidth !== pageWidth || boxTouches.get() !== touches) return
            const y = boxShownScroll(slot.geometry, boxScroll.get(), topInset.current)
            if (y !== null) slot.scroller.jump(y)
        }
        // at once where the box is measured already, and with every new place it gets while the page settles
        show()
        const stop = store.sub(playerBoxSlotAtom, show)
        const timers = [...TURN_SETTLE_MS.map(ms => setTimeout(show, ms)), setTimeout(stop, TURN_END_MS)]
        return () => {
            stop()
            timers.forEach(clearTimeout)
        }
    })
    React.useEffect(() => onTurn(), [window.width])
    // "Continue with episode N" waits only while its view is on screen (play-request.ts)
    const [playRequest, setPlayRequest] = useAtom(playRequestAtom)
    const openRequestedView = useLatestFunction(pickView)
    React.useEffect(() => {
        if (!playRequest) return
        const step = playRequestStep(playRequest, { focused, ready, mediaId, view, available: isBuiltInAnimeEntryViewAvailable(playRequest.view, serverStatus, hidden) })
        if (step.openView) openRequestedView(playRequest.view)
        // the view below may have taken the request in the same go
        if (step.request !== playRequest) setPlayRequest(current => current === playRequest ? step.request : current)
    }, [playRequest, focused, ready, mediaId, view, serverStatus, hidden, openRequestedView, setPlayRequest])
    React.useEffect(() => startScroll(), [mediaId, startScroll])
    // the same anime opened anew (not by Back) starts at the top too; the effect above only sees a new id
    useOnFreshOpen(startScroll)
    // Leaving the page resets the view: the next anime starts from its own first view. Only marked
    // here (`left`); the switch waits until the page shows again: done here it rebuilt the hidden page while Back's cover
    // flew into its card
    useFocusEffect(React.useCallback(() => () => {
        switchedFor.current = null
        setLeft(true)
    }, []))
    const dropPlayNext = useSetAtom(dropPlayNextAtom)
    useFocusEffect(React.useCallback(() => () => dropPlayNext(mediaId), [dropPlayNext, mediaId]))

    // A failed load (offline, server busy) shows an error with retry instead of leaving the page
    React.useEffect(() => {
        if (!mediaId || (!isLoading && !entry && !isError)) router.push("/")
    }, [entry, isLoading, isError, mediaId, router])

    // characters and relations (below the screen) come once the page has come in
    const moreReady = useAfterPageEnter(mediaId)
    // ...and a few frames after the episode rows (staged-count.ts), characters first, relations then, each in a frame of
    // their own. They sit under the views, not in them: a tab switch does not build them again.
    const moreStage = useStagedCount(MORE_STAGES, { first: 0, step: 1, active: moreReady, key: mediaId })
    // the views shown once stay built and hidden, a tab switch only shows them again (anime-entry-view.ts)
    const [storedBuilt, setBuilt] = React.useState<BuiltAnimeEntryViews>({ mediaId, views: [] })
    const built = builtAnimeEntryViews(storedBuilt, mediaId, view)
    if (built !== storedBuilt) setBuilt(built)

    if (isLoading) return <View className="flex-1 items-center justify-center"><ActivityIndicator color={colors.smAccent} size="large" /></View>
    // also an answer without the anime: an error with retry instead of an empty page
    if (!entry?.media && (isError || entry)) return <View className="flex-1 items-center justify-center gap-4 px-6">
        <Text className="text-center text-lg font-semibold">{t("This anime could not be loaded.", "Dieser Anime konnte nicht geladen werden.")}</Text>
        <Button intent="secondary" loading={isFetching} onPress={() => refetch()}>{t("Try again", "Erneut versuchen")}</Button>
    </View>
    if (!entry?.media) return null
    const pageView: AnimeEntryView = view

    const tabs = getAnimeEntryTabs(t, entry, serverStatus, hidden)
    const tabsRow = tabs.length > 0 && <Tabs value={view} onValueChange={value => pickView(value as AnimeEntryView)} items={tabs} wrap />
    // the pinned copy in New's narrow head slot sizes its segments by their labels (Classic keeps the even split)
    const pinnedRow = tabs.length > 0 && <Tabs value={view} onValueChange={value => pickView(value as AnimeEntryView)}
        items={getAnimeEntryTabs(t, entry, serverStatus, hidden, headerNew)} fit={headerNew} />
    // gap-6 as on the manga page, so "Relations" does not sit right under the last character
    const moreSection = foreign || !moreReady || moreStage < CHARACTERS_STAGE ? null : <View className="gap-6">
        <MediaEntryCharactersSection details={details} loading={detailsLoading} />
        {moreStage >= MORE_STAGES && <RelationsRecommendationsSection entry={entry} details={details} loading={detailsLoading} />}
    </View>
    // The tablet edition shows characters and relations across the whole page, under the anime and its episodes
    const bottomSection = rail ? undefined : moreSection
    const episodes = <View className="min-w-0">
        {/* a library file, torrent, debrid or saved episode of this anime plays on in a box here when made small */}
        <PlayerMediaBox mediaId={entry.mediaId} />
        <PluginWebviewSlot slot="before-anime-entry-episode-list" />
        {built.views.includes("library") && <React.Activity mode={pageView === "library" ? "visible" : "hidden"}>
            <EpisodeSection entry={entry} />
        </React.Activity>}
        {built.views.includes("torrentstream") && <React.Activity mode={pageView === "torrentstream" ? "visible" : "hidden"}>
            <TorrentStreamPage entry={entry} />
        </React.Activity>}
        {built.views.includes("debridstream") && <React.Activity mode={pageView === "debridstream" ? "visible" : "hidden"}>
            <DebridStreamPage entry={entry} />
        </React.Activity>}
        {built.views.includes("onlinestream") && <React.Activity mode={pageView === "onlinestream" ? "visible" : "hidden"}>
            <OnlinestreamPage entry={entry} />
        </React.Activity>}
        {!!bottomSection && <View style={{ marginTop: VIEW_BOTTOM_GAP[pageView] }}>{bottomSection}</View>}
        <PluginWebviewSlot slot="after-anime-entry-episode-list" />
    </View>

    const fresh = headSlots.fresh && !foreign
    // the banner can be turned off in Settings › UI; the head then stands on the calm page ground
    const banner = entryBannerShown(fresh, bannerOn)
    const Head = fresh ? NewEntryHeader : EntryHeader
    const toggleAbout = (textTop?: number) => {
        // "Less" stands below a long text: its start comes back into view, else the page would stand somewhere further down
        if (!wide && textTop !== undefined && textTop < contentTop) scrollRef.current?.scrollTo({ y: Math.max(0, pageScroll.get() + textTop - contentTop), animated: false })
        setAboutPicked(!(aboutPicked ?? foreign))
    }
    const inlineSwitch = !wide && tabs.length > 0 && <Animated.View ref={tabsAnchor} collapsable={false} onLayout={measureTabs} style={fresh ? inlineTabs : undefined}>{tabsRow}</Animated.View>
    const header = <Head entry={entry} details={details} detailsLoading={detailsLoading} wide={wide} tablet={rail} foreign={foreign}
        aboutOpen={aboutPicked ?? foreign} onAbout={toggleAbout} onEdit={() => setEditOpen(true)}
        onEpisodes={wide ? undefined : () => toEpisodes(!reduceMotion)}
        view={pageView} sources={tabs} onPickView={pickView}
        topRow={fresh || rail ? undefined : <ClassicTopRow onBack={() => trail.length > 0 ? trailBack() : router.back()}
            more={foreign ? undefined : <MoreButton tablet={false} onPress={() => setMoreOpen(true)} />} />}
        aboutMore={<AboutAnime entry={entry} title={entry.media.title?.userPreferred || ""} details={details} more />}
        actions={<View className="flex-row flex-wrap items-center gap-2">
            {!foreign && !fresh && rail && <MoreButton tablet onPress={() => setMoreOpen(true)} />}
            {!foreign && <PluginPageButtons kind="anime" media={entry.media} />}
            {pageView === "library" && !entry._isNakamaEntry && !isMediaServerEntry(entry) && !!entry.libraryData && <>
                <SilenceToggle mediaId={entry.mediaId} />
                <LockFilesToggle mediaId={entry.mediaId} allFilesLocked={entry.libraryData.allFilesLocked} />
            </>}
            {pageView === "library" && entry._isNakamaEntry && <SharedByChip />}
            {pageView === "library" && isMediaServerEntry(entry) && <FromServerChip entry={entry} />}
            {/* no top bar strip: the puzzle joins the actions */}
            <PluginTrayButton variant="bar" />
        </View>}
        after={<>
            <PluginWebviewSlot slot="after-media-entry-details" />
            {/* New: the switch comes last, right above the episodes, so no band opens between the pinned row and the source */}
            {!fresh && inlineSwitch}
            {!wide && <NextAiringEpisode entry={entry} glass={fresh} />}
            <EntryNotes entry={entry} />
            {fresh && inlineSwitch}
        </>} />

    // the same top as every page (page-top.ts) + 1rem
    // (on the phone the head's `pt-4`)
    const scrollPadding = {
        paddingTop: contentTop,
        paddingBottom: pageBottom,
    }

    // the long online list draws only the rows near the screen and follows the scrolling (windowed-rows.tsx)
    // the scroll content sits in one wrapper, so the player's box is measured in it (player-box.tsx)
    const scrollProps = {
        ref: scrollRef,
        onScroll: onBoxScroll,
        scrollEventThrottle: 16,
        onLayout: onScrollViewLayout,
        onContentSizeChange,
    }
    // one tree for both layouts, so a window change (picture in picture, turning the tablet) does not remount the
    // episodes with the online stream page and the player's box; only the left column comes and goes
    return <EntryScrollProvider value={scrollSignal}><BoxHostProvider value={boxHost}>
        {/* glass: the screen's one light from the cover, behind both columns */}
        <ScreenGlow color={entry?.media?.coverImage?.color} />
        {banner && wide && <AnimeEntryBanner media={entry.media} height={Math.round(window.height * 0.55)} follow={pageScroll} />}
        {banner && wide && <AnimeEntryBannerVeil height={Math.round(window.height * 0.55)} left={24 + entryColumnWidth(window.width)}
            edge={window.width >= 1400 ? 48 : 40} ramp={entry.media.bannerImage ? 0 : Math.round(entryColumnWidth(window.width) * 0.65)} follow={pageScroll} />}
        <View className={wide ? "flex-1 flex-row px-6" : "flex-1"} style={wide ? { columnGap: window.width >= 1400 ? 48 : 40 } : undefined}>
            {/* wide, the left column stays while only the right one scrolls; a column taller
                than the screen scrolls on its own. Characters and relations follow the episodes in the right column. */}
            {wide ? <ScrollView ref={columnRef} style={{ width: entryColumnWidth(window.width), flexGrow: 0 }} contentContainerStyle={scrollPadding}
                showsVerticalScrollIndicator={false}>
                {header}
            </ScrollView> : null}
            <Animated.ScrollView {...scrollProps} style={wide ? { minWidth: 0, flex: 1 } : { flex: 1 }}
                // style objects, not classes: uniwind's className reaches react-native's own components only
                contentContainerStyle={wide ? scrollPadding
                    : { ...scrollPadding, width: "100%", alignSelf: "center", paddingHorizontal: rail ? 24 : 0, ...(!rail ? { backgroundImage: pageTint(0, palette) } : null) }}>
                <View ref={setContent} collapsable={false} onLayout={e => onContentLayout(e.nativeEvent.layout.x, e.nativeEvent.layout.y)}>
                    {banner && !wide && <AnimeEntryBanner media={entry.media} height={scrollPadding.paddingTop + (rail ? 300 : 240)}
                        style={{ top: -scrollPadding.paddingTop, left: rail ? -24 : 0, right: rail ? -24 : 0 }} />}
                    {!wide && <View className={rail ? "pb-2" : fresh ? "px-4 pt-4" : "px-4 pb-2 pt-4"}>{header}</View>}
                    {/* "Episodes & playback" glides to it (its place in the wrapper + the wrapper's in the scroll content) */}
                    {/* phone: the content container's 1rem, below it the page's and the view's `pb-10` */}
                    <View className={wide ? "gap-4" : rail ? (fresh ? "pt-2" : "pt-4") : fresh ? "px-4 pb-24 pt-1" : "p-4 pb-24"} ref={episodesRef} collapsable={false} onLayout={event => { episodesY.current = event.nativeEvent.layout.y }}>
                        {/* as wide as the cards below: New's floating More has its own row above (headSlots.topRoom) */}
                        {wide && tabsRow}
                        {wide && <NextAiringEpisode entry={entry} glass={fresh} />}
                        {episodes}
                    </View>
                    {(wide || rail) && <View className="gap-6 pt-6">{moreSection}</View>}
                    <View className={wide || rail ? "" : "px-4"}><PluginWebviewSlot slot="anime-screen-bottom" /></View>
                </View>
            </Animated.ScrollView>
        </View>
        {fresh && <FloatingBackHead onBack={() => trail.length > 0 ? trailBack() : router.back()} edgeStyle={edgeStyle}
            middle={!wide && tabs.length > 0 ? <Animated.View style={pinnedTabs}>{pinnedRow}</Animated.View> : undefined}
            actions={<MoreButton tablet={false} floating onPress={() => setMoreOpen(true)} />} />}
        {!foreign && <AnimeEntryPhoneMenu entry={entry} details={details} open={moreOpen} onOpenChange={setMoreOpen} isLibraryView={view === "library"} />}
        {editOpen && !!entry.listData && <AnilistMediaEntrySheet media={entry.media} listData={entry.listData} type="anime" open={editOpen} onOpenChange={setEditOpen} />}
        <TorrentSearchPhone entry={entry} />
    </BoxHostProvider></EntryScrollProvider>
}
