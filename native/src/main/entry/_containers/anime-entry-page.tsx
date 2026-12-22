import { useLatestFunction } from "@/lib/helpers/debug"
import { ScreenGlow } from "@/components/ui/glass/screen-glow"
import { FloatingBackHead, useFloatingTop } from "@/components/shared/floating-head"
import { HEAD_ACTION_SIZE } from "@/components/shared/page-head"
import { entryBannerAtom, entryBannerShown } from "@/lib/theme/ui-settings"
import { __playback_dropPlayNextAtom } from "@/main/_atoms/playback.atoms"
import { usePart } from "@/lib/theme/use-ui-settings"
import { animeHeadSlots, headProgressTotal } from "@/main/entry/_lib/anime-head"
import { AnimeEntryBanner, AnimeEntryBannerVeil, ClassicTopRow, NewEntryHeader } from "@/main/entry/_containers/anime-entry-head"
import type { AL_AnimeDetailsById_Media, Anime_Entry } from "@/api/generated/types"
import { useGetAnilistAnimeDetails } from "@/api/hooks/anilist.hooks"
import { useAnimeEntryBulkAction, useGetAnimeEntry, useGetAnimeEntrySilenceStatus, useToggleAnimeEntrySilenceStatus } from "@/api/hooks/anime_entries.hooks"
import { useNavBarHeight } from "@/components/navigation/app-navigation"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { formatAverageScore } from "@/lib/helpers/score"
import { Tabs } from "@/components/ui/tabs/tabs"
import { Muted, Text } from "@/components/ui/text/text"
import { plural, useAppLanguage, useTr } from "@/lib/app-language"
import { dateFnsLocale } from "@/lib/i18n/format"
import { openInAppBrowser } from "@/lib/helpers/browser"
import { userScoreColor } from "@/main/_features/media/_lib/media-card"
import { useNakamaStatus } from "@/main/_features/nakama/nakama-manager"
import { useRouter } from "@/lib/navigation"
import { getImageUrl } from "@/lib/server/assets"
import { isCustomSource } from "@/lib/server/utils"
import { entryColumnGaps, entryColumnWidth, WIDE_MIN_WIDTH } from "@/lib/tablet-ui"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { accentGlow, type GlowStop, type Palette } from "@/lib/theme/palette"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { AnilistMediaEntryButton, AnilistMediaEntrySheet } from "@/main/_features/media/_containers/anilist-media-entry-sheet"
import { formatLabel, MEDIA_STATUS_LABELS, plainDescription } from "@/main/_features/media/_lib/media-labels"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { listStatusLabel } from "@/main/discover/_lib/discover-phone"
import { EntryFacts } from "@/main/entry/_components/entry-facts"
import { EntryCredits } from "@/main/entry/_components/entry-credits"
import type { TagInput } from "@/main/entry/_lib/entry-credits"
import { airingPeriod } from "@/main/entry/_lib/anime-meta"
import { useStagedCount } from "@/main/entry/_lib/staged-count"
import { isMediaServerEntry } from "@/main/entry/_lib/media-server-play"
import { useMediaServerMapping, useMediaServerStatus } from "@/api/hooks/mediaserver.hooks"
import { useMdblistRatings } from "@/api/hooks/trackers.hooks"
import { mdblistRatingLine } from "@/main/settings/_lib/settings-trackers"
import { isTvmazeId } from "@/core/tvmaze/tvmaze"
import { AnimeEntryPhoneMenu, entryTitle } from "@/main/entry/_containers/entry-actions/anime-entry-phone-menu"
import { MediaServerMatchSheet } from "@/main/entry/_containers/entry-actions/media-server-match-sheet"
import { subjectOfMapping } from "@/main/entry/_lib/media-server-match"
import { PluginPageButtons } from "@/main/_features/plugin/plugin-actions"
import { PluginTrayButton } from "@/main/_features/plugin/plugin-tray"
import { PluginWebviewSlot } from "@/main/_features/plugin/plugin-webview"
import { EpisodeSection } from "@/main/entry/_containers/episode-list/episode-section"
import { EntryScrollProvider, useEntryScrollSignal } from "@/main/entry/_containers/episode-list/windowed-rows"
import { MediaEntryCharactersSection } from "@/main/_features/media/_components/media-entry-characters-section"
import { EntryAboutLinks } from "@/main/_features/media/_components/entry-about-links"
import { RelationsRecommendationsSection } from "@/main/entry/_components/relations-recommendations-section"
import { DebridStreamPage } from "@/main/entry/_containers/debrid-stream/debrid-stream-page"
import { TorrentSearchPhone } from "@/main/entry/_containers/torrent-search/torrent-search-phone"
import { TorrentStreamPage } from "@/main/entry/_containers/torrent-stream/torrent-stream-page"
import {
    __anime_entryPageViewAtom,
    __anime_hiddenEntryViewsAtom,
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
} from "@/main/entry/_lib/anime-entry-view"
import { SubDubCounts } from "@/main/onlinestream/_components/sub-dub-counts"
import { OnlinestreamPage } from "@/main/onlinestream/_containers/onlinestream-page"
import { player_onlineAtom } from "@/main/onlinestream/_lib/onlinestream-player.atoms"
import { addSeconds } from "date-fns/addSeconds"
import { format } from "date-fns/format"
import { formatDistanceToNow } from "date-fns/formatDistanceToNow"
import { useCloseOnBack } from "@/components/ui/core/back-handler"
import { useFocusEffect, useIsFocused, useLocalSearchParams } from "expo-router"
import { usePagePreview } from "@/lib/page-preview"
import { useNavPillReport, useOnFreshOpen } from "@/lib/nav/fresh-open"
import { useSetRouteParams } from "@/lib/route-params"
import { Image } from "expo-image"
import { useAfterPageEnter, useCoverFlightPageBackSteps, useCoverFlightTarget } from "@/components/shared/cover-flight"
import { usePageBottomPad, usePageTop } from "@/components/shared/phone-screen"
import { useImageFade } from "@/components/ui/core/image-fade"
import { useAtom, useAtomValue, useSetAtom, useStore } from "jotai"
import { playRequestAtom, playRequestStep } from "@/main/entry/_lib/play-request"
import BadgeCheck from "lucide-react-native/icons/badge-check"
import Bell from "lucide-react-native/icons/bell"
import BellOff from "lucide-react-native/icons/bell-off"
import CalendarDays from "lucide-react-native/icons/calendar-days"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import EllipsisVertical from "lucide-react-native/icons/ellipsis-vertical"
import Info from "lucide-react-native/icons/info"
import LockOpen from "lucide-react-native/icons/lock-open"
import Server from "lucide-react-native/icons/server"
import Share2 from "lucide-react-native/icons/share-2"
import Star from "lucide-react-native/icons/star"
import React from "react"
import { ActivityIndicator, Pressable, ScrollView, useWindowDimensions, View } from "react-native"
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useReducedMotion, useScrollOffset, useSharedValue } from "react-native-reanimated"
import { BoxHostProvider, boxScroll, boxTouches, player_boxLiveAtom, player_boxSlotAtom, PlayerMediaBox, useBoxHost } from "@/main/_features/player/player-box"
import { boxPageWidth, boxShownScroll, boxVisible } from "@/main/_features/player/player-chrome"
import { player_fullscreenAtom } from "@/main/_features/player/player.atoms"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useGetMyShows, useUpdateMyShows } from "@/api/hooks/other_sources.hooks"

/*
 * The anime page (anime-entry-page.tsx, meta-section.tsx, mobile-anime-header.tsx, mobile-anime.css + tablet.css):
 * cover and title, the progress with Edit, "Episodes & playback", About, the actions (More, notifications, file lock),
 * the source tabs, the next episode's airing, then the chosen source's episodes. Phones stack everything; tablets show a
 * bigger cover, and from 1000dp the header is the left column with the tabs and episodes on the right.
 *
 * Opening the page never starts playback (handle-play-on-mount only plays for "Continue", and only with the player, E3).
 * Sources whose native screen does not exist yet are not offered (NATIVE_VIEW_READY); since 2.15 all three have one, and
 * an anime outside the library opens on online streaming when it is on (getAutomaticAnimeEntryView), as in 2.0.33.
 * More › Tabs lists all three. Torrent and debrid streaming list their episodes and open the torrent sheet; online
 * streaming has its own source view (onlinestream-page.tsx). Characters, relations and recommendations follow the episodes on phones and run
 * across the page under everything on tablets (tablet.css `.tablet-entry-more`).
 * No dark top bar strip over the page as in 2.0.32/2.0.33 (Nick 10.11.): the page starts at the shared page top
 * (page-top.ts); the plugin tray (puzzle) and the plugins' round buttons sit beside More, their pages in the page's
 * slots (2.17). Plugin episode tabs are not here yet (docs §9). An anime of the
 * Nakama host's library shows "Shared by <host>" beside More (2.13). The tapped cover flies into the header's (E5, cover-flight.tsx).
 */

/** `.mobile-shared-chip`: the anime comes from the Nakama host's library */
function SharedByChip() {
    const colors = useThemeColors()
    const t = useTr()
    const host = useNakamaStatus()?.hostConnectionStatus?.username
    return (
        <View accessibilityLabel={`${t("Shared by", "Geteilt von")} ${host ?? ""}`.trim()}
            className="min-h-12 flex-row items-center gap-2 rounded-full bg-sm-accent-softer pl-3.5 pr-4">
            <Share2 size={20} color={colors.smAccent} />
            <Text numberOfLines={1} className="text-sm font-semibold">{t("Shared by", "Geteilt von")} {host}</Text>
        </View>
    )
}

/** The same chip for an anime of the media server: "From <server>"; tapping it opens "Change match" (as More does) */
function FromServerChip({ entry }: { entry: Anime_Entry }) {
    const colors = useThemeColors()
    const t = useTr()
    const server = useMediaServerStatus().data?.serverName || t("media server", "Medienserver")
    const label = t("From {server}", "Von {server}").replace("{server}", server)
    const { data: serverMatch } = useMediaServerMapping(entry.mediaId)
    const [matchOpen, setMatchOpen] = React.useState(false)
    const chip = <>
        <Server size={20} color={colors.smAccent} />
        <Text numberOfLines={1} className="text-sm font-semibold">{label}</Text>
    </>
    if (!serverMatch) return (
        <View accessibilityLabel={label} className="min-h-12 flex-row items-center gap-2 rounded-full bg-sm-accent-softer pl-3.5 pr-4">{chip}</View>
    )
    return <>
        <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={t("Change match", "Zuordnung ändern")} onPress={() => setMatchOpen(true)}
            className="min-h-12 flex-row items-center gap-2 rounded-full bg-sm-accent-softer pl-3.5 pr-4 active:bg-sm-accent-soft">{chip}</Pressable>
        <MediaServerMatchSheet subject={subjectOfMapping(serverMatch, entryTitle(entry))} open={matchOpen} onOpenChange={setMatchOpen}
            cover={entry.media?.coverImage?.medium || entry.media?.coverImage?.large} />
    </>
}


/** The page tint (mobile-anime.css) from `top` dp down */
function pageTint(top: number, palette: Palette) {
    const stops: GlowStop[] = [[0.16, 0], [0.11, 56], [0.085, 172], [0.055, 312], [0.028, 453], [0.01, 581]]
    return accentGlow(stops.map(([alpha, at]) => [alpha, at + top] as const), 696 + top, palette)
}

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
    const setRouteParams = useSetRouteParams()
    const serverStatus = useServerStatus()
    // R22: inside Settings → UI's live preview the page shows the preview's anime, keeps its view to itself and takes no player
    const preview = usePagePreview()
    const routeParams = useLocalSearchParams<{ id?: string, tab?: string }>()
    const params: { id?: string, tab?: string } = preview ? { id: preview.params.id } : routeParams
    const mediaId = params.id ? params.id : null
    // a title of TVmaze (negative id): no AniList list, characters, relations or streaming sources yet, only its episodes
    const foreign = !!mediaId && isTvmazeId(Number(mediaId))
    const { data: entry, isLoading, isError, refetch, isFetching } = useGetAnimeEntry(mediaId)
    const { data: details, isLoading: detailsLoading } = useGetAnilistAnimeDetails(mediaId)
    const [atomView, setAtomView] = useAtom(__anime_entryPageViewAtom)
    const [previewView, setPreviewView] = React.useState<AnimeEntryView>(atomView)
    const storedView = preview ? previewView : atomView
    const setView = preview ? setPreviewView : setAtomView
    const storedHidden = useAtomValue(__anime_hiddenEntryViewsAtom)
    const bannerOn = useAtomValue(entryBannerAtom)
    const hidden = React.useMemo(() => [...storedHidden, ...NOT_READY_VIEWS], [storedHidden])
    const switchedFor = React.useRef<string | null>(null)
    // the wide tablet's left column, which scrolls on its own (r16)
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
    // The jump glides down the page instead of cutting (mobile-anime-header.tsx glideToEpisodes), except with reduced motion
    const reduceMotion = useReducedMotion()
    // part "anime-header" (4.6.0 package 11a): its one switch point, Classic head or New head with floating buttons
    const headerNew = usePart("anime-header") === "new"
    const headSlots = animeHeadSlots(headerNew ? "new" : "classic")

    // The page's first view, once per anime: the link's tab, the default source, the automatic view.
    // The page is a tab of the main navigator and stays mounted while another one shows: coming back after leaving it
    // – also through a link with the same anime and tab, like a playlist's next online episode – picks the first view
    // again (web: a new page mount per visit). The hidden page keeps its view until then (shownAnimeEntryView).
    const focused = useIsFocused()
    // R17 (Stresstest 7): the anime page shrinks the floating pill as every other page does
    const reportPill = useNavPillReport()
    // r22: an Animated.ScrollView, its offset drives the player's box on the UI thread (player-box.tsx)
    const { scrollRef, host: boxHost, onScroll: onBoxScroll, onScrollViewLayout, onContentSizeChange, setContent, onContentLayout } =
        useBoxHost({ focused: focused && !preview, topInset: insets.top, onScrollSignal: scrollSignal.emit, onScrollY: reportPill, signalMs: SCROLL_SIGNAL_MS })
    // the right column's own offset for the wide banner (written only by this ScrollView's events, so right when the page shows
    // again); a ScrollView mounted anew (after the loading state) starts at the top without an event
    const pageScroll = useScrollOffset(scrollRef)
    // New (Kritik 3): the view switch pins between Back and More once it reaches the buttons' lower edge; the scroll edge
    // fades in as the banner leaves, so nothing reads sharp under the buttons
    const headTop = useFloatingTop()
    const tabsY = useSharedValue(-1)
    // r10a: the switch pins where it meets the pinned copy's place (centred in the buttons' row), not once it passed under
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
    // Rest 2: while pinned, the switch in the page steps out, so only one shows (light mode let it read through the edge)
    const inlineTabs = useAnimatedStyle(() => ({
        opacity: tabsY.get() > 0 && pageScroll.get() > tabsY.get() - headTop - tabsLift.get() ? 0 : 1,
    }))
    // r10c: once the switch is pinned the edge is full, so nothing above the switch reads through under the clock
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
    // r22: this anime's online stream still plays (box or mini player): coming back opens the online view, so its box
    // takes the player again (player-box.tsx)
    const onlineMediaId = useAtomValue(player_onlineAtom)?.params.mediaId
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

    // An anime opened from this page (relations, recommendations) takes over the same page with its id; Back goes back
    // through them like the WebView's history did, then leaves the page as usual
    const [trail, setTrail] = React.useState<string[]>([])
    const [shownId, setShownId] = React.useState(mediaId)
    const [backTo, setBackTo] = React.useState<string | null>(null)
    // only while the page is shown: an anime opened from elsewhere later starts a new trail (the blur cleared shownId)
    if (focused && shownId !== mediaId) {
        setShownId(mediaId)
        if (mediaId === backTo) setBackTo(null)
        else if (shownId && mediaId) setTrail(list => [...list, shownId])
    }
    // r10c New: the episodes' top lands right under the floating row (measured on screen), so the source starts 12dp below it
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
        const playing = () => store.get(player_boxLiveAtom) && !store.get(player_fullscreenAtom) ? store.get(player_boxSlotAtom) : null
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
        const stop = store.sub(player_boxSlotAtom, show)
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
    // V3: the same anime opened anew (not by Back) starts at the top too; the effect above only sees a new id
    useOnFreshOpen(startScroll)
    // the cover flight's way back (registered later) lets these steps go first
    useCoverFlightPageBackSteps(trail.length > 0)
    const trailBack = () => {
        const previous = trail[trail.length - 1]
        setTrail(list => list.slice(0, -1))
        setBackTo(previous)
        setRouteParams({ id: previous, tab: undefined })
    }
    useCloseOnBack(trail.length > 0, trailBack)

    // Leaving the page resets the view (the web's useUnmount): the next anime starts from its own first view. Only marked
    // here (`left`); the switch waits until the page shows again: done here it rebuilt the hidden page while Back's cover
    // flew into its card
    useFocusEffect(React.useCallback(() => () => {
        switchedFor.current = null
        setLeft(true)
        // the next anime opened from elsewhere starts a new trail
        setTrail([])
        setBackTo(null)
        setShownId(null)
    }, []))
    const dropPlayNext = useSetAtom(__playback_dropPlayNextAtom)
    useFocusEffect(React.useCallback(() => () => dropPlayNext(mediaId), [dropPlayNext, mediaId]))

    // A failed load (offline, server busy) shows an error with retry instead of leaving the page
    React.useEffect(() => {
        if (!mediaId || (!isLoading && !entry && !isError)) router.push("/")
    }, [entry, isLoading, isError, mediaId, router])

    // characters and relations (below the screen) come once the page has come in
    const moreReady = useAfterPageEnter(mediaId)
    // ...and a few frames after the episode rows (staged-count.ts), characters first, relations then, each in a frame of
    // their own. They sit under the views, not in them (P4): a tab switch does not build them again.
    const moreStage = useStagedCount(MORE_STAGES, { first: 0, step: 1, active: moreReady, key: mediaId })
    // P4: the views shown once stay built and hidden, a tab switch only shows them again (anime-entry-view.ts)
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
    const tabsRow = tabs.length > 0 && <Tabs value={view} onValueChange={value => pickView(value as AnimeEntryView)} items={tabs} />
    // N1: the pinned copy in New's narrow head slot sizes its segments by their labels (Classic keeps the even split)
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
        {/* r22: a library file, torrent, debrid or saved episode of this anime plays on in a box here when made small */}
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
    // R19 (Nick): the banner can be turned off in Settings › UI; the head then stands on the calm page ground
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
            {/* r10c New: the switch comes last, right above the episodes, so no band opens between the pinned row and the source */}
            {!fresh && inlineSwitch}
            {!wide && <NextAiringEpisode entry={entry} glass={fresh} />}
            <EntryNotes entry={entry} />
            {fresh && inlineSwitch}
        </>} />

    // the same top as every page (page-top.ts; Nick 10.11.: no dark 80dp strip as in 2.0.32) + `[data-mobile-anime]`'s 1rem
    // (on the phone the head's `pt-4`)
    const scrollPadding = {
        paddingTop: contentTop,
        paddingBottom: pageBottom,
    }

    // the long online list draws only the rows near the screen and follows the scrolling (windowed-rows.tsx, r18)
    // r22: the scroll content sits in one wrapper, so the player's box is measured in it (player-box.tsx)
    const scrollProps = {
        ref: scrollRef,
        onScroll: onBoxScroll,
        scrollEventThrottle: 16,
        onLayout: onScrollViewLayout,
        onContentSizeChange,
    }
    // r22: one tree for both layouts, so a window change (picture in picture, turning the tablet) does not remount the
    // episodes with the online stream page and the player's box; only the left column comes and goes
    return <EntryScrollProvider value={scrollSignal}><BoxHostProvider value={boxHost}>
        {/* glass (package 5): the screen's one light from the cover, behind both columns */}
        <ScreenGlow color={entry?.media?.coverImage?.color} />
        {banner && wide && <AnimeEntryBanner media={entry.media} height={Math.round(window.height * 0.55)} follow={pageScroll} />}
        {banner && wide && <AnimeEntryBannerVeil height={Math.round(window.height * 0.55)} left={24 + entryColumnWidth(window.width)}
            edge={window.width >= 1400 ? 48 : 40} follow={pageScroll} />}
        <View className={wide ? "flex-1 flex-row px-6" : "flex-1"} style={wide ? { columnGap: window.width >= 1400 ? 48 : 40 } : undefined}>
            {/* r16 (Nick 10.11., not in 2.0.33): wide, the left column stays while only the right one scrolls; a column taller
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
                    {/* phone: the content container's 1rem, below it the page's and the view's `pb-10` (anime-entry-page.tsx 2.0.32) */}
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

/** The anime's facts under the title (entry-facts.tsx): its studios, ranking badges and genres */
const AnimeEntryFacts = React.memo(function AnimeEntryFacts({ media, details, detailsLoading, wide }: {
    media: NonNullable<Anime_Entry["media"]>
    details?: AL_AnimeDetailsById_Media
    detailsLoading: boolean
    wide: boolean
}) {
    const studios = React.useMemo(() => details?.studios?.nodes?.flatMap(s => s?.id && s.name ? [{ id: s.id, name: s.name }] : []) ?? [], [details?.studios])
    const genres = (media.genres?.length ? media.genres : details?.genres) ?? []
    return <EntryFacts kind="anime" studios={studios} rankings={details?.rankings} genres={genres} loading={detailsLoading && !details} wide={wide} />
})

/** The header (mobile-anime-header.tsx): identity, progress with Edit, the jump to the episodes, About, the actions */
function EntryHeader({ entry, details, detailsLoading, wide, tablet, foreign, onEpisodes, actions, after, topRow, aboutOpen, onAbout, onEdit }: {
    entry: Anime_Entry
    /** R18 (V4): Classic's phone head starts with Back and More (it had neither Back nor a place for More) */
    topRow?: React.ReactNode
    /** New's (anime-entry-head.tsx); Classic shows its sources as the tabs and its About below */
    view?: AnimeEntryView
    sources?: unknown
    onPickView?: unknown
    aboutMore?: React.ReactNode
    /** kept by the page: turning the tablet builds the head anew, the open text and the edit sheet stay */
    aboutOpen: boolean
    onAbout: () => void
    onEdit: () => void
    /** a title of TVmaze: its source instead of the AniList progress, About open */
    foreign: boolean
    details?: AL_AnimeDetailsById_Media
    detailsLoading: boolean
    wide: boolean
    tablet: boolean
    onEpisodes?: () => void
    actions: React.ReactNode
    after: React.ReactNode
}) {
    const colors = useThemeColors()
    const light = usePalette().mode === "light"
    const t = useTr()
    const { width } = useWindowDimensions()
    const media = entry.media!
    const listData = entry.listData
    const title = media.title?.userPreferred || media.title?.romaji || media.title?.english || "Anime"
    const cover = media.coverImage?.extraLarge || media.coverImage?.large
    const coverWidth = wide ? (width >= 1400 ? 208 : 176) : tablet ? 136 : 88
    const progressTotal = headProgressTotal(media.episodes, media.nextAiringEpisode?.episode, listData?.progress ?? 0)
    const status = media.status && MEDIA_STATUS_LABELS[media.status] ? t(...MEDIA_STATUS_LABELS[media.status]) : media.status
    // the tapped cover flies into this one (cover-flight.tsx); hidden until it lands
    const { coverRef, onLoad: onCoverLoad, hidden: coverHidden } = useCoverFlightTarget(media.id, cover ? getImageUrl(cover) : undefined)
    const fade = useImageFade()

    // wide: the parts sit in tablet.css's page grid (no gap); the phone and a narrow tablet keep the header's 1rem gap
    const gaps = wide ? entryColumnGaps("anime") : null
    // R18 (V4): the AniList average as New shows it, ★ x.x out of 10
    const average = formatAverageScore(media.meanScore, t("en", "de") === "de")
    return <View className={gaps ? undefined : "gap-4"}>
        {topRow}
        <View className={cn(wide ? "items-start gap-4" : "flex-row flex-wrap items-end gap-4")}>
            {/* The cover loads at once and first, not lazily (entry-cover-transition.ts: the flight waited for a lazy one) */}
            <View ref={coverRef} collapsable={false} style={{ width: coverWidth, aspectRatio: tablet ? 23 / 33 : 88 / 124, elevation: 10, shadowColor: "#000", shadowOpacity: 0.8, shadowRadius: 14, shadowOffset: { width: 0, height: 12 } }}
                className="items-center justify-center overflow-hidden rounded-surface-sm border border-white/5 bg-sm-surface-control">
                {cover ? <Image source={getImageUrl(cover)} cachePolicy="memory-disk" recyclingKey={getImageUrl(cover)} priority="high" contentFit="cover" style={{ position: "absolute", inset: 0, opacity: coverHidden ? 0 : 1 }}
                    onLoad={onCoverLoad} transition={coverHidden ? null : fade} accessibilityLabel={title} accessibilityIgnoresInvertColors />
                    : <Text accessibilityLabel={t("No cover", "Kein Cover")} className="text-sm-text-subtle">◇</Text>}
            </View>
            <View className={cn("min-w-0", !wide && "min-w-[160px] flex-1")}>
                <Text accessibilityRole="header" numberOfLines={4} className={cn("font-bold text-sm-text", tablet ? "text-[28px] leading-[35px] tracking-[-0.56px]" : "text-[22px] leading-[28px] tracking-[-0.44px]")}>{title}</Text>
                <Muted className="mt-1.5">{[media.format === "MOVIE" && formatLabel(t, media.format), airingPeriod(t, media), status, foreign && "TVmaze"].filter(Boolean).join(" ·\u00a0")}</Muted>
                {!!average && <View className="mt-2 flex-row">
                    <View accessibilityLabel={t(`Average score ${average}`, `Durchschnittswertung ${average}`)}
                        className="h-7 flex-row items-center gap-1 rounded-full bg-sm-surface-raised px-2.5">
                        <Star size={13} color={colors.smAccent} fill={colors.smAccent} />
                        <Text className="text-[13px] font-semibold text-sm-text" style={{ fontVariant: ["tabular-nums"] }}>{average}</Text>
                    </View>
                </View>}
                <MdblistRatingLine mediaId={media.id} />
                {/* episodes with subtitles and dubbed at the chosen online provider (4.5.1) */}
                {!foreign && <SubDubCounts mediaId={media.id} />}
            </View>
        </View>

        {!foreign && <AnimeEntryFacts media={media} details={details} detailsLoading={detailsLoading} wide={wide} />}

        {!foreign && <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1 border-y border-sm-line py-3" style={gaps ? { marginTop: gaps.progress } : undefined}>
            <View className="min-w-0 flex-1">
                <Text className="text-[11px] leading-6 font-semibold uppercase tracking-[0.88px] text-sm-text-subtle">{t("Your progress", "Dein Fortschritt")}</Text>
                <View className="h-8 flex-row items-center gap-2">
                    {!!listData?.score && <View className="flex-row items-center gap-1 rounded-full px-2 py-0.5" style={{ backgroundColor: userScoreColor(listData.score) }}>
                        <Star size={14} color="#fff" fill={listData.score >= 90 ? "#fff" : "transparent"} />
                        <Text className="text-base font-bold text-white">{listData.score / 10}</Text>
                    </View>}
                    <Text className={cn("text-xl font-bold", light ? "text-sm-text" : "text-white")}>
                        {listData?.progress ?? 0}
                        <Text className={cn("text-xl font-bold", light ? "text-sm-text" : "text-white", (!listData?.progress || listData.progress !== progressTotal) && (light ? "text-sm-text-muted" : "text-white/60"))}>{progressTotal ? `/${progressTotal}` : ""}</Text>
                    </Text>
                </View>
            </View>
            <AnilistMediaEntryButton media={media} listData={listData} type="anime" onEdit={onEdit} />
            {!!listData?.status && <Muted className="w-full">{listStatusLabel(t, "anime", listData.status)}{listData.repeat ? ` · ${plural(t, listData.repeat, ["1 rewatch", "{0} rewatches"], ["1 Wiederholung", "{0} Wiederholungen"])}` : ""}</Muted>}
        </View>}
        {foreign && <OwnShowBar mediaId={media.id} progress={listData?.progress ?? 0} total={media.episodes ?? undefined} marginTop={gaps?.progress} />}

        {/* the upright tablet too: as wide as the progress, About and the actions around it (was tablet.css's 18rem pill) */}
        {!!onEpisodes && <Pressable accessibilityRole="button" onPress={onEpisodes}
            className={cn("min-h-12 flex-row items-center justify-center gap-2 rounded-full bg-brand-500 px-5 py-3 active:bg-brand-600")}>
            <Text className="text-[15px] font-semibold text-white">{t("Episodes & playback", "Folgen & Wiedergabe")}</Text>
            <Text className="text-[15px] font-semibold text-white">↓</Text>
        </Pressable>}

        <View className="border-b border-sm-line" style={gaps ? { marginTop: gaps.about } : undefined}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: aboutOpen }} onPress={() => onAbout()}
                className="min-h-12 flex-row items-center gap-1.5 py-3 active:opacity-70">
                {aboutOpen ? <ChevronDown size={16} color={colors.smTextSubtle} /> : <ChevronRight size={16} color={colors.smTextSubtle} />}
                <Text className="text-[15px] font-semibold">{t("About this anime", "Über diesen Anime")}</Text>
            </Pressable>
            {aboutOpen && <AboutAnime entry={entry} title={title} details={foreign ? undefined : details} />}
        </View>

        {gaps ? <View style={{ marginTop: gaps.actions }}>{actions}</View> : actions}
        {gaps ? <View className="gap-4 pt-4">{after}</View> : after}
    </View>
}

function AboutAnime({ entry, title, details, more }: { entry: Anime_Entry, title: string, details?: AL_AnimeDetailsById_Media, more?: boolean }) {
    const t = useTr()
    const media = entry.media!
    const english = media.title?.english
    const romaji = media.title?.romaji
    // `.mobile-anime-details > p`: margin .25rem 0 .9rem – between two paragraphs the margins collapse to .9rem
    const p = "mb-[14.4px] text-sm leading-[22.4px] text-sm-text-muted"
    return <View>
        {/* VT7: the page's title stands above already; the other ones say what they are */}
        {((!!english && english !== title) || (!!romaji && romaji !== title)) && <Text className="mb-1 mt-1 text-[13px] font-semibold text-sm-text-subtle">{t("Other titles", "Andere Titel")}</Text>}
        {!!english && english !== title && <Text className={p}>{english}</Text>}
        {!!romaji && romaji !== title && romaji !== english && <Text className={p}>{romaji}</Text>}
        {/* New shows the synopsis itself (anime-entry-head.tsx): here only the other titles, credits and links */}
        {!more && <Text className={p}>{plainDescription(media.description) || t("No description available.", "Keine Beschreibung verfügbar.")}</Text>}
        {/* no score here (2.0.32); studio, genres and ranking badges sit under the title (EntryFacts) */}
        <EntryCredits kind="anime" staff={details?.staff?.edges} tags={(details as (typeof details & { tags?: TagInput[] | null }))?.tags} />
        <EntryAboutLinks onOpen={openInAppBrowser}
            anilistUrl={isCustomSource(entry.mediaId) || isTvmazeId(entry.mediaId) ? undefined : `https://anilist.co/anime/${entry.mediaId}`}
            trailerUrl={media.trailer?.id && media.trailer.site === "youtube" ? `https://www.youtube.com/watch?v=${media.trailer.id}` : undefined} />
    </View>
}

function MoreButton({ tablet, floating, onPress }: { tablet: boolean, floating?: boolean, onPress: () => void }) {
    const colors = useThemeColors()
    const t = useTr()
    return <Pressable accessibilityRole="button" accessibilityLabel={t("More for this anime", "Mehr zu diesem Anime")} onPress={onPress}
        className={cn("h-12 flex-row items-center justify-center gap-2 rounded-full active:bg-sm-accent-soft", floating ? "" : "bg-sm-surface-raised", tablet ? "pl-3.5 pr-[18px]" : "w-12")}>
        <EllipsisVertical size={tablet ? 18 : 22} color={tablet || floating ? colors.smText : colors.smTextMuted} />
        {tablet && <Text className="text-sm font-semibold">{t("More", "Mehr")}</Text>}
    </Pressable>
}

/** Notifications for new episodes of this anime on or off (anime-entry-silence-toggle.tsx) */
function SilenceToggle({ mediaId }: { mediaId: number }) {
    const colors = useThemeColors()
    const t = useTr()
    const { isSilenced, isLoading } = useGetAnimeEntrySilenceStatus(mediaId)
    const { mutate, isPending } = useToggleAnimeEntrySilenceStatus()
    return <Pressable accessibilityRole="button" accessibilityLabel={isSilenced ? t("Unmute notifications", "Benachrichtigungen einschalten") : t("Mute notifications", "Benachrichtigungen stummschalten")}
        disabled={isLoading || isPending} onPress={() => mutate({ mediaId })}
        className="h-12 w-12 items-center justify-center rounded-full bg-sm-surface-raised active:bg-sm-surface-control">
        {isLoading || isPending ? <ActivityIndicator size="small" color={colors.smTextMuted} /> : isSilenced ? <BellOff size={20} color={colors.smWarning} /> : <Bell size={20} color={colors.smTextMuted} />}
    </Pressable>
}

/** Lock or unlock all of this anime's files (toggle-lock-files-button.tsx) */
function LockFilesToggle({ mediaId, allFilesLocked }: { mediaId: number, allFilesLocked: boolean }) {
    const colors = useThemeColors()
    const t = useTr()
    const { mutate, isPending } = useAnimeEntryBulkAction(mediaId)
    const [locked, setLocked] = React.useState(allFilesLocked)
    const [stored, setStored] = React.useState(allFilesLocked)
    if (stored !== allFilesLocked) {
        setStored(allFilesLocked)
        setLocked(allFilesLocked)
    }
    return <Pressable accessibilityRole="button" accessibilityLabel={locked ? t("Unlock all files", "Alle Dateien entsperren") : t("Lock all files", "Alle Dateien sperren")}
        disabled={isPending} onPress={() => {
            // shown at once; a failed toggle puts the icon back (the error toast comes from the request)
            const before = locked
            setLocked(!before)
            mutate({ mediaId, action: "toggle-lock" }, { onError: () => setLocked(before) })
        }}
        className="h-12 w-12 items-center justify-center rounded-full bg-sm-surface-raised active:bg-sm-surface-control">
        {isPending ? <ActivityIndicator size="small" color={colors.smTextMuted} /> : locked ? <BadgeCheck size={20} color={colors.smSuccess} /> : <LockOpen size={20} color={colors.smWarning} />}
    </Pressable>
}

/** "Episode 9 in 3 days · Friday" (next-airing-episode.tsx) */
function NextAiringEpisode({ entry, glass }: { entry: Anime_Entry, glass?: boolean }) {
    const language = useAppLanguage()
    const colors = useThemeColors()
    const t = useTr()
    const next = entry.media?.nextAiringEpisode
    if (!next) return null
    const locale = dateFnsLocale(language)
    // airingAt is the fixed moment; timeUntilAiring was only right when the entry was fetched
    const at = next.airingAt ? new Date(next.airingAt * 1000) : addSeconds(new Date(), next.timeUntilAiring || 0)
    // r10a New: a calm pill on its own ground, legible over the banner's light part in light mode too
    if (glass) return <View className="flex-row flex-wrap items-center gap-2 self-start rounded-full bg-sm-surface-raised/95 px-4 py-2.5">
        <CalendarDays size={16} color={colors.smTextMuted} />
        <Text className="text-[15px] font-semibold text-sm-text">{t("Episode", "Folge")} {next.episode}</Text>
        <Text className="text-[15px] text-sm-text">{formatDistanceToNow(at, { addSuffix: true, ...locale })}</Text>
        <Text className="text-[15px] text-sm-text-muted">{format(at, "EEEE", locale)}</Text>
    </View>
    return <View className="flex-row flex-wrap items-center gap-2">
        <Text className="text-lg font-semibold">{t("Episode", "Folge")} {next.episode}</Text>
        <Text className="text-lg">{formatDistanceToNow(at, { addSuffix: true, ...locale })}</Text>
        <CalendarDays size={18} color={colors.smTextMuted} />
        <Text className="text-lg text-sm-text-muted">{format(at, "EEEE", locale)}</Text>
    </View>
}

function EntryNotes({ entry }: { entry: Anime_Entry }) {
    const colors = useThemeColors()
    const light = usePalette().mode === "light"
    const t = useTr()
    return <>
        {entry.downloadInfo?.hasInaccurateSchedule && <View>
            <Muted>{t("There is no exact schedule for this anime.", "Für diesen Anime gibt es keinen genauen Sendeplan.")}</Muted>
            <Muted>{t("Look online for the exact air dates.", "Die genauen Termine findest du im Internet.")}</Muted>
        </View>}
        {(!entry.anidbId || entry.anidbId === 0) && !isCustomSource(entry.mediaId) && entry.media?.status !== "NOT_YET_RELEASED" &&
            <View className="flex-row items-center gap-1 opacity-50">
                <Info size={14} color={light ? colors.smText : "#e5e7eb"} />
                <Text className={cn("text-sm", light ? "text-sm-text" : "text-[#e5e7eb]")}>{t("There are no episode details for this anime.", "Für diesen Anime gibt es keine Angaben zu den Folgen.")}</Text>
            </View>}
    </>
}

/** A title of TVmaze (negative id): its progress kept on the device and the button of "My shows" (core/tvmaze/own-shows.ts) */
function OwnShowBar({ mediaId, progress, total, marginTop }: { mediaId: number, progress: number, total?: number, marginTop?: number }) {
    const light = usePalette().mode === "light"
    const t = useTr()
    const { data: shows } = useGetMyShows()
    const { mutate, isPending } = useUpdateMyShows()
    const listed = !!shows?.some(show => show.id === mediaId)
    const next = progress + 1
    return <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1 border-y border-sm-line py-3" style={marginTop !== undefined ? { marginTop } : undefined}>
        <View className="min-w-0 flex-1">
            <Text className="text-[11px] leading-6 font-semibold uppercase tracking-[0.88px] text-sm-text-subtle">{t("Your progress", "Dein Fortschritt")}</Text>
            <Text className={cn("text-xl font-bold", light ? "text-sm-text" : "text-white")}>
                {progress}
                <Text className={cn("text-xl font-bold", light ? "text-sm-text" : "text-white", progress !== total && (light ? "text-sm-text-muted" : "text-white/60"))}>{total ? `/${total}` : ""}</Text>
            </Text>
            {progress > 0 && (!total || next <= total) && <Muted>{t(`Continue with episode ${next}`, `Weiter mit Folge ${next}`)}</Muted>}
        </View>
        <Button intent={listed ? "secondary" : "primary"} loading={isPending} onPress={() => mutate({ mediaId, listed: !listed })}>
            {listed ? t("Remove from My shows", "Aus „Meine Serien“ entfernen") : t("Add to My shows", "Zu „Meine Serien“ hinzufügen")}
        </Button>
    </View>
}

/** MDBList's ratings under the title, quiet; nothing without a key or a known rating */
function MdblistRatingLine({ mediaId }: { mediaId: number }) {
    const language = useAppLanguage()
    const { data } = useMdblistRatings(mediaId)
    const line = mdblistRatingLine(data?.ratings ?? [], language)
    if (!line) return null
    return <Muted className="mt-1">{line}</Muted>
}
