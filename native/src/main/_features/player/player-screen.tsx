import { GlassFill, useGlass } from "@/components/ui/glass/glass-surface"
import type { NativePlayer_PlaybackInfo } from "@/api/generated/types"
import { streamFileAddress } from "@/lib/server/without-server"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/app-language"
import { setAppLockPictureInPicture } from "@/lib/app-lock/app-lock"
import { openInPlayerApp } from "@/lib/external-player-link/open-external-player"
import { openWithWatchedAsk } from "@/lib/external-player-link/watched-after-player"
import { useThemeColors } from "@/lib/theme/appearance"
import { showsRail } from "@/lib/tablet-ui"
import { backdropImageOf } from "@/lib/helpers/media-images"
import { getImageUrl } from "@/lib/server/assets"
import { useEpisodeSpoilerState } from "@/lib/theme/anime-spoilers"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import {
    assSubtitlePos, barButtonHitSlop, barsHeight, barsSubtitleMargin, BOX_BAR_FADE, BOX_SKIP_HEIGHT, bottomPad, boxControlSizes, centreGap,
    controlSizes, headerPills, NARROW_SUB_LINES, narrowSubtitle, narrowSubtitleScale, PILL_FONT, PILL_GAP, PILL_HEIGHT, PILL_ICON, PILL_PAD, pictureArea, restingSubtitleMargin, sideSubtitleMargin, SKIP_HEIGHT, skipRow, SUB_MARGIN_X,
    textRoom, topPad,
} from "./control-sizes"
import { useIsTabletScreen } from "@/lib/use-tablet-ui"
import { getSkipChapters } from "@/main/_features/media-core/media-core-chapters"
import { mediaCorePreferencesAtom } from "@/main/_features/media-core/media-core-preferences"
import { useSkipData } from "@/main/_features/video-core/_lib/aniskip"
import { useIntroDbSkip, vc_introDbSkipAtom } from "@/main/_features/video-core/_lib/introdb"
import {
    vc_autoNextAtom,
    vc_autoPlayVideoAtom,
    vc_autoSkipOPEDAtom,
    vc_beautifyImageAtom,
    vc_highlightOPEDChaptersAtom,
    vc_settings,
    vc_sleepTimerAtom,
    vc_storedMutedAtom,
    vc_storedPlaybackRateAtom,
    vc_storedVolumeAtom,
    vc_storedVolumeBoostAtom,
    vc_videoFitAtom,
} from "@/main/_features/video-core/video-core.atoms"
import { ExpoMpvView, type ExpoMpvViewProps, type ExpoMpvViewRef } from "expo-mpv"
import { GestureDetector, usePanGesture } from "react-native-gesture-handler"
import { scheduleOnRN } from "react-native-worklets"
import { Image } from "expo-image"
import { useKeepAwake } from "expo-keep-awake"
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router"
import { useAtom, useAtomValue, useSetAtom } from "jotai"
import Captions from "lucide-react-native/icons/captions"
import Film from "lucide-react-native/icons/film"
import Gauge from "lucide-react-native/icons/gauge"
import Maximize from "lucide-react-native/icons/maximize"
import Minimize from "lucide-react-native/icons/minimize"
import Settings from "lucide-react-native/icons/settings"
import SkipBack from "lucide-react-native/icons/skip-back"
import SkipForward from "lucide-react-native/icons/skip-forward"
import RefreshCw from "lucide-react-native/icons/refresh-cw"
import X from "lucide-react-native/icons/x"
import React from "react"
import { type BarsStore, barsTimeStore, createBarsStore, createPlayerTimeStore, type PlayerTimeStore, useBarsShown, usePlayerTime } from "./player-time"
import { beginTrackLoad, createTrackLoadGuard, trackEpisodeKey, trackLoadCurrent } from "./track-load"
import { AccessibilityInfo, ActivityIndicator, BackHandler, type GestureResponderEvent, Pressable, StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native"
import Animated, { Easing, FadeIn, FadeOut, type SharedValue, useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Path, Text as SvgText } from "react-native-svg"
import { type MenuAnchor, PlayerMenu, type PlayerMenuPage } from "./player-menu"
import { assStyleCount, colourProperties, subtitleKind, subtitleLookProperties, timeBarPieces, type TimeBarPiece } from "./player-menu-logic"
import { mpvVolume } from "./player-volume"
import { PICTURE_TEXT_SHADOW, PlayerLoading, usePickAnotherTorrent } from "./torrent-stream-overlay"
import { miniPlayerTitle, suggestsOtherTorrent } from "./torrent-stream-state"
import { endedEarlyText, playerErrorText, playingKind } from "./player-error"
import type { StreamStart } from "./player-restart"
import {
    activeSkipSegment,
    aniSkipSegments,
    introDbSegmentsOf,
    mergeSkipSegments,
    AUTO_NEXT_SECONDS,
    BOOST_RATE,
    canEnterPip,
    canHold,
    classifyTap,
    clampTime,
    countdownTick,
    DOUBLE_TAP_MS,
    doubleTapSeekSeconds,
    heldRate,
    seekBase,
    seekSettling,
    seekStep,
    endAction,
    endedEarly,
    playedPosition,
    readTrackList,
    stillEnded,
    type PendingSeek,
    formatTime,
    HIDE_DELAY_MS,
    isPlayingState,
    languageList,
    LONG_PRESS_MS,
    mkvNumberToMpvId,
    MPV_OPEN_OPTIONS,
    mpvHeaderOptions, streamHeadersOf,
    mpvTrackValue,
    mpvIdToMkvNumber,
    pickTrack,
    type PlayerTrack,
    ofOpenEpisode,
    runningQuality,
    rememberLanguage,
    rememberTrack,
    SCRUB_IDLE,
    type ScrubState,
    scrubDown,
    scrubMove,
    scrubUp,
    playAfterBarSeek,
    SEEK_BACK_SECONDS,
    SEEK_FORWARD_SECONDS,
    remoteEpisode,
    sessionQueue,
    shouldSendCompleted,
    sideOf,
    type Side,
    type SkipSegment,
    pictureFitProperties,
    playerEpisodeTitle,
    playsFromStart,
    type TapMemory,
    toPlayerTrack,
    holdHostWhilePlaying,
    holdsHostNow,
    sourceAudioFiles,
    sourceMpvOptions,
    sourceMpvOptionValues,
    sleepTimerExpired,
} from "./player-logic"
import { useSubtitleTranslation } from "./use-subtitle-translation"
import { player_anime4kAtom, player_castingAtom, player_decodingAtom, player_videoOutputAtom, player_fullscreenAtom, player_leavingAtom, player_miniAtom, player_seekBackAtom, player_seekForwardAtom, player_trackMemoryAtom } from "./player.atoms"
import { playRequestAtom } from "@/main/entry/_lib/play-request"
import { anime4kModeOf } from "./player-anime4k"
import { mpvHwdec, videoDecodingOf, videoOutputOf } from "./player-decoding"
import { anime4kOpenOptions } from "./player-anime4k-files"
import { subtitleFontOpenOptions } from "./player-subtitle-font-files"
import { boxScroll, player_boxSlotAtom, player_nowAtom } from "./player-box"
import { SHEET_PICTURE_TOP, sheetPictureAlign } from "./player-window-layout"
import { castTitle, playerCastUrl } from "./player-cast"
import { CastPill, CastSheet, usePlayerCast } from "./player-cast-panel"
import { endPlayerOrientation, setVideoFullscreenOrientation, turnForView } from "./player-system"
import {
    boxFrame, boxInView, boxOwner, boxPageWidth, COVER_FRAMES, coverWaitMs, leavesUnderCover, pictureKeepsShape, turnsIntoFull, isScrollDrag, askPlayOnLoad, dropPlayOnLoad, loadStart, MINI_BAR, MINI_CARD, type MiniFrame, miniFrame, type MiniOrigin, miniOriginAfter, miniPlayCommand, takePlayOnLoad, type PlaceEvent, placeStep, playEpisodeKey, rotationStep,
    HUD_PLACE, playerView, progressFraction,
    FIRST_PICTURE_MS, firstPictureShown, loadingPicture, miniBarSpan, retryWay, SKIP_ALONE_MS, skipAloneLeft, SPINNER_DELAY_MS,
} from "./player-chrome"
import { useNavBarHeight } from "@/components/navigation/app-navigation"
import { usePlayerPlaylist } from "./use-player-playlist"
import { type OfflinePlayback, offlinePositionToSave, offlineWatched } from "@/main/android-downloads/_lib/offline-playback"
import { askForDownloadNotices } from "@/main/android-downloads/_lib/download-notifications"
import { useMobileOfflineDownload } from "@/api/hooks/mobile_offline.hooks"
import { successFeedback } from "@/lib/feedback"
import type { OnlinePlayback } from "@/main/onlinestream/_lib/onlinestream-player.atoms"
import { holdHost, isHostProvider, releaseHost } from "@/aniyomi"
import { preferredOnlineSubtitle } from "@/main/onlinestream/_lib/onlinestream-source"
import { usePlayerLoadEvents } from "./player-load-events"
import { useKeepStream } from "./use-keep-stream"
import { usePlayerContinuity } from "./player-continuity"
import { type PlayerCommands, usePlayerServer } from "./use-player-server"
import { usePlaylistManager } from "@/main/_features/playlists/_containers/global-playlist-manager"
import { playlistNavigation } from "@/main/_features/playlists/lib/mobile-playlist-state"

/*
 * The app's player (E3): mpv (expo-mpv) with the old app's controls rebuilt (media-core-control-bar, VideoControlInjector.kt):
 * centre buttons −5 / play / +10, bars that hide after 5 s while playing, a time bar that scrubs only after 10 px
 * sideways, double tap −5/+10 on either half, long press = 2x. Swipes do nothing: no swipe-to-seek, and no brightness or
 * volume swipes either (Nick 24.11.); a swipe or long press never toggles the controls.
 * r22 (Nick 11.11.): one player, three places (player-chrome playerView): fullscreen over everything, the box on its anime
 * page (2.0.x inline player), the mini player anywhere else. The bottom-right button switches fullscreen ↔ small (box or
 * mini), during loading too; Back in fullscreen makes it small; it always plays on (the mpv view is never remounted,
 * only its frame moves). The mini player's × closes it.
 */

type ViewRef = React.ComponentRef<typeof View>

// Bars: in 180 ms, out faster (140 ms), strong ease-out (lib/motion MOTION_EASE_OUT); pills and HUDs fade 150/120 ms
const BAR_IN_MS = 180
const BAR_OUT_MS = 140
/** The turn out of fullscreen, the page's own scroll and the measuring of the card */
const BOX_SETTLE_MS = 700
/** 16:9 as large as the row around it allows: its full height, shrunk with its shape to the width (player-chrome pictureKeepsShape) */
const SHAPED = { height: "100%", aspectRatio: 16 / 9, flexShrink: 1 } as const
const SHAPED_ROW = { flexDirection: "row", alignItems: "center", justifyContent: "center" } as const
const TURN_COVER = { position: "absolute", top: 0, bottom: 0, left: "-200%", width: "400%", backgroundColor: "#000" } as const

/** Runs once this many frames are drawn; the returned function calls it off */
function afterFrames(count: number, run: () => void) {
    let left = count
    let frame = requestAnimationFrame(function step() {
        left -= 1
        if (left > 0) frame = requestAnimationFrame(step)
        else run()
    })
    return () => cancelAnimationFrame(frame)
}
const BAR_EASE = Easing.bezier(0.23, 1, 0.32, 1)
const POP_IN = FadeIn.duration(150).easing(BAR_EASE)
const POP_OUT = FadeOut.duration(120)
/** The loading picture gives way to the video's first one */
const PICTURE_OUT = FadeOut.duration(180).easing(BAR_EASE)
// the time over the picture: a soft dark shadow under the white digits
const TIME_SHADOW = PICTURE_TEXT_SHADOW

type SurfaceGesture = {
    x: number, y: number, side: Side, kind: "boost" | "scroll" | null, moved: boolean,
    /** window position at the start and the last two moves (the box scrolls the page by them, r22) */
    pageX: number, pageY: number, last: { y: number, t: number }, previous: { y: number, t: number }
}

/** the 2x text while a long press speeds the video up */
type Hud = { text: string }

/**
 * The mpv view whose speed the UI thread sets (useAnimatedProps), so a held finger gets 2x on time even while JS is busy.
 * A class: Reanimated finds the native view through it (ExpoMpvView's own ref is only its command object).
 */
class MpvHost extends React.Component<ExpoMpvViewProps & { player: React.Ref<ExpoMpvViewRef> }> {
    render() {
        const { player, ...props } = this.props
        return <ExpoMpvView ref={player} {...props} />
    }
}
const AnimatedMpvView = Animated.createAnimatedComponent(MpvHost)

/** An episode of the offline library (android-downloads/_lib/offline-playback.ts): own position, no server channel. */
export type PlayerOffline = {
    playback: OfflinePlayback
    hasNext: boolean
    playNext: () => void
    /** stores where the player stopped, in ms (0 after the end) */
    /** watched: it counts as watched now (end or 80 % when closed) */
    savePosition: (positionMs: number, watched?: boolean, playing?: boolean) => void
}

// The offline position is stored this often while playing, and on pause, close and end (OfflineActivity.kt savePosition)
const OFFLINE_SAVE_EVERY_S = 15

export function PlayerScreen({ info, loadingState, playbackError, onClose, offline, online, startingMediaId, failedStart, onRestart, onClearError }: {
    info: NativePlayer_PlaybackInfo | null
    loadingState: string | null
    playbackError: string | null
    onClose: () => void
    offline?: PlayerOffline
    /** an online stream (onlinestream page): its episode list, quality, subtitle preference and "Save this episode" */
    online?: OnlinePlayback
    /** the anime of the torrent or debrid stream asked for last */
    startingMediaId?: number
    /** the torrent or debrid stream that did not start: "Try again" sends its request once more */
    failedStart?: StreamStart | null
    onRestart?: () => void
    /** takes playbackError away, when "Try again" opens the same address again */
    onClearError?: () => void
}) {
    const colors = useThemeColors()
    const t = useTr()
    const insets = useSafeAreaInsets()
    const window = useWindowDimensions()
    const isTablet = useIsTabletScreen()
    const reduceMotion = useMotionMode() === "reduced"
    const mpv = React.useRef<ExpoMpvViewRef>(null)

    const [small, setSmall] = useAtom(player_miniAtom)
    const setFullscreen = useSetAtom(player_fullscreenAtom)
    const [leaving, setLeaving] = useAtom(player_leavingAtom)
    const landscape = window.width > window.height
    // on the way out the pages and the system bars come back as soon as the window is upright, still under the cover
    const holdsScreen = !small && !(leaving && !landscape)
    React.useLayoutEffect(() => setFullscreen(holdsScreen), [holdsScreen, setFullscreen])
    React.useEffect(() => () => {
        setFullscreen(false)
        setLeaving(false)
    }, [setFullscreen, setLeaving])
    const casting = useAtomValue(player_castingAtom)
    const [trackMemory, setTrackMemory] = useAtom(player_trackMemoryAtom)
    const seekBack = useAtomValue(player_seekBackAtom)
    const seekForward = useAtomValue(player_seekForwardAtom)
    const settings = useAtomValue(vc_settings)
    const preferences = useAtomValue(mediaCorePreferencesAtom)
    const autoNext = useAtomValue(vc_autoNextAtom)
    const [autoSkip, setAutoSkip] = useAtom(vc_autoSkipOPEDAtom)
    const [sleepTimer, setSleepTimer] = useAtom(vc_sleepTimerAtom)
    const [speed, setSpeed] = useAtom(vc_storedPlaybackRateAtom)

    const mediaId = info?.media?.id
    const progressNumber = info?.episode?.progressNumber
    const { data: skipData } = useSkipData(info?.media?.idMal, progressNumber ?? -1)
    // IntroDB adds to AniSkip (recaps, gaps, TVmaze titles); not asked when the file has chapters or the switch is off
    const introDbOn = useAtomValue(vc_introDbSkipAtom)
    const { data: introDbData } = useIntroDbSkip(mediaId, progressNumber, introDbOn && !(info?.mkvMetadata?.chapters?.length))
    const continuity = usePlayerContinuity(info?.id, offline ? undefined : mediaId)
    const serverPlaylist = usePlayerPlaylist(offline || online ? null : info)
    const playlistManager = usePlaylistManager()
    // offline: the next saved episode of the anime, no previous (OfflinePlayerView.kt auto next)
    // a running playlist: its previous/next episode, whatever plays (web video-core-playlist.tsx)
    // online: the provider's episode list of the online stream page
    const playlist: Pick<typeof serverPlaylist, "hasNextEpisode" | "hasPreviousEpisode" | "playEpisode"> = offline
        ? { hasNextEpisode: offline.hasNext, hasPreviousEpisode: false, playEpisode: which => { if (which === "next") offline.playNext() } }
        : playlistManager.currentPlaylist
            ? playlistNavigation(playlistManager.nextPlaylistEpisode, playlistManager.prevPlaylistEpisode, playlistManager.playEpisode)
            : online
                ? { hasNextEpisode: online.hasNext, hasPreviousEpisode: online.hasPrevious, playEpisode: which => online.events.current?.playEpisode(which) }
                : serverPlaylist

    // ── Per-episode state; a new playback id starts fresh ──
    const [playbackId, setPlaybackId] = React.useState(info?.id)
    const [loaded, setLoaded] = React.useState(false)
    const [playing, setPlaying] = React.useState(false)
    const [buffering, setBuffering] = React.useState(true)
    // mpv shows the opened file, no longer the last one's picture (firstPictureShown)
    const [started, setStarted] = React.useState(false)
    const openedId = React.useRef<string | undefined>(undefined)
    // position and buffer live outside React state: the 500 ms ticks redraw the time, the bar and the mini bar only
    const [timeStore] = React.useState(createPlayerTimeStore)
    const setPosition = React.useCallback((value: number) => timeStore.set({ position: value }), [timeStore])
    const [duration, setDuration] = React.useState(0)
    const [tracks, setTracks] = React.useState<PlayerTrack[]>([])
    const [audioId, setAudioId] = React.useState(0)
    const [subId, setSubId] = React.useState(0)
    // the tracks of this episode are picked (they go into the cast stream)
    const [tracksReady, setTracksReady] = React.useState(false)
    const [countdown, setCountdown] = React.useState<number | null>(null)
    const [videoError, setVideoError] = React.useState<string | null>(null)
    // "Try again" of an address the player already has: a new mpv view (count) opens it where it stopped (at)
    const [retry, setRetry] = React.useState<{ count: number, at: number | null }>({ count: 0, at: null })
    // closing: the player goes black and the screen turns back at once; mpv lets go of its surface meanwhile
    const [closing, setClosing] = React.useState(false)
    if (playbackId !== info?.id) {
        setPlaybackId(info?.id)
        setLoaded(false)
        setPlaying(false)
        setBuffering(true)
        setStarted(false)
        timeStore.set({ position: 0, buffered: 0 }, true)
        setDuration(0)
        setTracks([])
        setAudioId(0)
        setSubId(0)
        setTracksReady(false)
        setCountdown(null)
        setVideoError(null)
        setRetry(previous => ({ ...previous, at: null }))
        // a stream that takes the place of a closing one keeps this player: it must not stay black
        setClosing(false)
    }
    // between two server streams there is no info for a moment: the last episode's picture stands meanwhile, not black
    const [lastInfo, setLastInfo] = React.useState(info)
    if (info && info.id !== lastInfo?.id) setLastInfo(info)
    const pictureInfo = info ?? (startingMediaId === undefined || lastInfo?.media?.id === startingMediaId ? lastInfo : null)
    // the tracks belong to one episode: the next one can keep the playback id ("file") and only change the address
    const episodeKey = trackEpisodeKey(info?.id, info?.streamUrl)
    const [trackEpisode, setTrackEpisode] = React.useState(episodeKey)
    if (trackEpisode !== episodeKey) {
        setTrackEpisode(episodeKey)
        setTracks([])
        setAudioId(0)
        setSubId(0)
        setTracksReady(false)
    }
    const episodeKeyRef = React.useRef(episodeKey)
    React.useLayoutEffect(() => { episodeKeyRef.current = episodeKey }, [episodeKey])
    // loads of an earlier episode (or an earlier load of this one) leave the tracks alone
    const [trackLoad] = React.useState(createTrackLoadGuard)

    // shown or hidden lives outside React state too: only the bars' own layers hear of it (BarsLayer), a tap on the picture
    // does not draw this whole screen again in the middle of the fade
    const [bars] = React.useState(createBarsStore)
    const [barsTime] = React.useState(() => barsTimeStore(timeStore, bars))
    // PL2: the bars' fade reads this on the UI thread; it changes with the touch, before React draws the new state
    const barsOn = useSharedValue(1)
    // PL2 A6: with TalkBack on the bars never hide by themselves (hidden, their buttons are out of its reach)
    const screenReader = useScreenReader()
    const screenReaderRef = React.useRef(screenReader)
    React.useLayoutEffect(() => {
        screenReaderRef.current = screenReader
    }, [screenReader])
    const setBars = React.useCallback((on: boolean) => {
        barsOn.set(on ? 1 : 0)
        bars.set(on)
    }, [barsOn, bars])
    const [pip, setPip] = React.useState(false)
    const pipRef = React.useRef(false)
    // the app lock does not count picture in picture as away; a player that goes while in it leaves no picture behind
    React.useEffect(() => () => setAppLockPictureInPicture(false), [])
    // ── Where the player is (r22): full, the box on its anime page, or the mini player ──
    const owner = boxOwner(!!online, mediaId)
    const setNow = useSetAtom(player_nowAtom)
    React.useEffect(() => {
        setNow({ owner })
    }, [owner, setNow])
    React.useEffect(() => () => setNow(null), [setNow])
    const slot = useAtomValue(player_boxSlotAtom)
    const boxSlot = slot && owner && slot.owner === owner ? slot : null
    const placed = playerView(small, !!boxSlot)
    const [seenLandscape, setSeenLandscape] = React.useState(landscape)
    const view = turnsIntoFull(placed, isTablet, landscape, seenLandscape) ? "full" : placed
    // picture in picture shows the whole window: the player fills it, whatever its place in the app
    const layoutView = pip ? "full" : view
    const mini = layoutView === "mini"
    const box = layoutView === "box" ? boxSlot : null
    const fullscreen = view === "full"
    // where the mini player came from: a tap on it goes back there (player-chrome placeStep)
    const [place, setPlace] = React.useState<{ view: typeof view, origin: MiniOrigin }>({ view, origin: "full" })
    if (place.view !== view) setPlace({ view, origin: miniOriginAfter(place.view, view, place.origin) })
    const router = useRouter()
    // the page on screen, read only by the mini player's tap: kept in a ref by RouteProbe, so a navigation does not
    // re-render the whole player
    const routeRef = React.useRef<RouteSnapshot>({ pathname: "", id: undefined })
    // a phone's fullscreen shows its controls once the window stands as it should (player-chrome coverWaitMs)
    const side = landscape ? "landscape" : "upright"
    const [settledSide, setSettledSide] = React.useState<typeof side | null>(null)
    if (!fullscreen && settledSide) setSettledSide(null)
    const settled = settledSide === side && !leaving
    const settling = fullscreen && !isTablet && !settled
    React.useEffect(() => {
        if (!fullscreen || isTablet || leaving) return
        const timer = setTimeout(() => setSettledSide(side), coverWaitMs(false, side === "landscape"))
        return () => clearTimeout(timer)
    }, [fullscreen, isTablet, leaving, side, window.width, window.height, insets.top, insets.bottom, insets.left, insets.right])
    // the fullscreen came from turning the phone with the box shown (player-chrome rotationStep)
    const rotatedRef = React.useRef(false)
    const [menuOpen, setMenuOpen] = React.useState(false)
    const [menuPage, setMenuPage] = React.useState<PlayerMenuPage>("main")
    // the bar button the menu hangs from in landscape (2.0.32: each menu is a popover out of its own button)
    const [menuAnchor, setMenuAnchor] = React.useState<MenuAnchor | null>(null)
    const rootRef = React.useRef<ViewRef>(null)
    // the player's own volume (top bar speaker, 2.0.32 MediaCoreVolumeButton)
    const [volume, setVolume] = useAtom(vc_storedVolumeAtom)
    const [muted, setMuted] = useAtom(vc_storedMutedAtom)
    const volumeBoost = useAtomValue(vc_storedVolumeBoostAtom)
    // "Auto play" off: a loaded episode waits paused (mpv always starts on load)
    const autoPlay = useAtomValue(vc_autoPlayVideoAtom)
    const openMenu = (page: PlayerMenuPage, button: ViewRef | null) => {
        setMenuPage(page)
        // mpv had no track list within loadTracks' reads (readTrackList gives up): read it again, so the menu offers the
        // tracks and a chosen subtitle can still be selected
        if (tracksReady && tracks.length === 0) void refreshTracks()
        const root = rootRef.current
        if (!button || !root) {
            setMenuAnchor(null)
            setMenuOpen(true)
            return
        }
        root.measureInWindow((rootX, rootY) => button.measureInWindow((x, y, width, height) => {
            setMenuAnchor({ x: x - rootX, y: y - rootY, width, height })
            setMenuOpen(true)
        }))
    }
    // long press = 2x on the UI thread: the held flag, the chosen rate and the pause flag the gesture reads there
    const holding = useSharedValue(false)
    const chosenRate = useSharedValue(speed)
    const pausedOnUi = useSharedValue(true)
    React.useEffect(() => {
        chosenRate.set(speed)
    }, [speed, chosenRate])
    const mpvRate = useAnimatedProps(() => ({ speed: heldRate(holding.get(), chosenRate.get()) }))
    const [hud, setHud] = React.useState<Hud | null>(null)
    const [ripple, setRipple] = React.useState<{ side: Side, text: string, key: number } | null>(null)
    const [message, setMessage] = React.useState<string | null>(null)
    // the time's tap flips it; a change of the setting ("Timestamp") counts again
    const remainingSetting = preferences.timestampMode === "remaining"
    const [remainingFlip, setRemainingFlip] = React.useState<{ setting: boolean, remaining: boolean } | null>(null)
    const remainingMode = remainingFlip && remainingFlip.setting === remainingSetting ? remainingFlip.remaining : remainingSetting
    const flipRemaining = () => setRemainingFlip({ setting: remainingSetting, remaining: !remainingMode })

    const timeRef = React.useRef({ currentTime: 0, duration: 0, paused: true })
    // how far playback really got (player-logic playedPosition): a broken stream's jump to its end is not counted
    const playedRef = React.useRef({ played: 0, previous: 0, seeking: false })
    const completedRef = React.useRef(false)
    const endedRef = React.useRef(false)
    // set the moment close() starts: mpv may still report the end (or a countdown tick lands) while it lets go of its
    // surface, and nothing may start after X
    const closingRef = React.useRef(false)
    const playingRef = React.useRef(false)
    // mpv keeps its pause flag across files, so an episode picked while the last one was paused would load paused: with
    // "Auto play" it starts on load instead (old <video autoplay>), unless a pause came in while it loaded (r21)
    const playOnLoad = React.useRef(false)
    // the segments skipped by themselves: going back into one plays it
    const skippedRef = React.useRef(new Set<number>())
    // the playback on screen, read by close() after its wait
    const playbackRef = React.useRef(info?.id)
    // a seek's target until mpv reports it: a 2nd double tap right after the 1st starts there, not at the old time
    const pendingSeek = React.useRef<PendingSeek>(null)
    const hideTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    React.useEffect(() => {
        // the last episode's time must not be saved or reported for this one while it loads (or never opens)
        timeRef.current = { currentTime: 0, duration: 0, paused: true }
        pendingSeek.current = null
        openedId.current = undefined
        playedRef.current = { played: 0, previous: 0, seeking: false }
        completedRef.current = false
        playOnLoad.current = true
        playingRef.current = false
        endedRef.current = false
        skippedRef.current.clear()
        closingRef.current = false
        playbackRef.current = info?.id
    }, [info?.id])

    // ── Source: wait for the watch history so continuity can start at the last position (web handleCanPlay) ──
    const waiting = !!continuity.waitForWatchHistory
    const historyItem = continuity.watchHistory?.item
    // an online stream that changed quality/server/provider carries on where it was (web previousState → initialState)
    const retryStart = online && !online.pageGone ? null : retry.at
    const offlineStart = retryStart ?? offline?.playback.startSeconds ?? online?.startSeconds
    const startPosition = React.useMemo(() => {
        if (offlineStart !== undefined) return offlineStart
        if (!info || !progressNumber || !historyItem?.duration) return 0
        return continuity.getEpisodeContinuitySeekTo(progressNumber, 0, historyItem.duration)
    }, [offlineStart, info, progressNumber, historyItem, continuity])
    // mpv options that only apply when a file opens go in first, into every mpv view: a refreshed online stream gets a
    // new view (its key below), which starts without them and without the subtitle look
    const viewKey = (online ? `online-${online.reload}` : "file") + (retry.count ? `-${retry.count}` : "")
    // a stream played without the server's proxy brings the provider's headers; they are open options too. Through the
    // proxy (always, unless the core area "streams" is on) there are none and the key is the view's key as before
    // a file of a Nakama host brings its token as a header (phase 7e); any other file clears the fields of the one before,
    // so a host's token never goes to another address
    const fileHeaders = online ? undefined : streamHeadersOf(info)
    const headerOptions = React.useMemo(() => mpvHeaderOptions(online ? online.headers : fileHeaders), [online, fileHeaders])
    // the source's own mpv options (only those of player-logic's fixed list); kept by their text so a new info object
    // with the same options does not set them again. A source without them leaves the key as before
    const sourceOptionsKey = JSON.stringify(sourceMpvOptions(info))
    const sourceOptions = React.useMemo(() => JSON.parse(sourceOptionsKey) as [string, string][], [sourceOptionsKey])
    // every option of the list is set, the ones the source leaves out to their defaults: a quality/server change in the
    // same view never keeps the options of the source before
    const sourceOptionValues = React.useMemo(() => sourceMpvOptionValues(sourceOptions), [sourceOptions])
    const optionsKey = (headerOptions.length ? `${viewKey}|${headerOptions[0][1]}` : viewKey) + (sourceOptions.length ? `|${sourceOptionsKey}` : "")
    const [optionsView, setOptionsView] = React.useState<string | null>(null)
    const mpvOptionsSet = optionsView === optionsKey
    // Anime4K shaders (settings → Playback) go in with the open options; a shader file that cannot be provided gives an
    // empty list and the episode plays without them (player-anime4k-files.ts)
    const anime4k = anime4kModeOf(useAtomValue(player_anime4kAtom))
    const hwdec = mpvHwdec(videoDecodingOf(useAtomValue(player_decodingAtom)))
    const videoOutput = videoOutputOf(useAtomValue(player_videoOutputAtom))
    React.useEffect(() => {
        const view = mpv.current
        if (!view) return
        let alive = true
        // the bundled subtitle font goes in with them, before any subtitle track loads (player-subtitle-font.ts)
        void Promise.all([anime4kOpenOptions(anime4k), subtitleFontOpenOptions()])
            .then(([shaderOptions, fontOptions]) => Promise.all([...MPV_OPEN_OPTIONS, ...headerOptions, ...sourceOptionValues, ...shaderOptions, ...fontOptions]
                .map(([name, value]) => view.setPropertyString(name, value).catch(() => {}))))
            .then(() => alive && setOptionsView(optionsKey))
        return () => {
            alive = false
        }
    }, [optionsKey, headerOptions, sourceOptionValues, anime4k])
    // a stream of one of the extension host's sources may come from the host's own server: the host stays bound while
    // it plays (full or mini player) or stays open in full. A paused mini player or a closed player holds nothing, so
    // the host's idle unbind counts (its image server still answers busy while it serves). Any other stream holds nothing
    const holdsHost = holdsHostNow(!!online && isHostProvider(online.params.provider), playing, mini)
    React.useEffect(() => holdHostWhilePlaying(holdsHost, holdHost, releaseHost), [holdsHost])
    // offline episodes do not wait for the watch history; every mode waits for the open options (preroll, E3 device fix)
    const source = info?.streamUrl && (offline || !waiting) && mpvOptionsSet ? info.streamUrl : undefined

    // ── Server channel (not for offline episodes) ──
    const commands = React.useRef<PlayerCommands>(null)
    const origin = React.useMemo(() => online ? { playbackType: "onlinestream" as const, onlinestreamParams: online.params } : undefined, [online])
    // an online stream tells the server about itself once it has its URL (not while the page is still getting the source)
    const events = usePlayerServer(info, commands, !offline && (!online || !!info?.streamUrl), origin)
    const onlineEvents = online?.events
    const kind = playingKind(info, !!offline, !!online)
    // video-loaded with the source, video-loaded-metadata + video-can-play once mpv opened the file (web order)
    const loadEvents = usePlayerLoadEvents(info?.id, !!source, { loaded: events.loaded, metadata: events.loadedMetadata, canPlay: events.canPlay })

    // ── Offline position ──
    const savedAtRef = React.useRef(0)
    const saveOffline = React.useCallback((seconds: number, ended: boolean, watched = false, playing = false) => {
        // an episode whose file is not open yet keeps the position it has
        if (!offline || !ofOpenEpisode(openedId.current, info?.id)) return
        savedAtRef.current = seconds
        offline.savePosition(offlinePositionToSave(seconds, ended), watched, playing)
    }, [offline, info?.id])

    // ── "Save this episode" (online streams): the Go server downloads from the provider URL (no app token in it) ──
    const { mutate: download, isPending: saving } = useMobileOfflineDownload()
    const saveEpisode = () => {
        const request = online?.download
        if (!request || saving) return
        download(request, {
            onSuccess: () => {
                successFeedback()
                toast.success(t("Download started. See Downloads for progress.", "Download gestartet. Den Fortschritt siehst du unter Downloads."))
                void askForDownloadNotices().catch(() => undefined)
            },
        })
    }

    // ── "Keep in library" (torrent streams, 4.2.0): the stream's torrent into the torrent client ──
    const keepStream = useKeepStream(info, !!offline, !!online)

    // ── Helpers ──
    // an open menu, sheet, cast panel or volume pill keeps the bars (set below, read by the timer)
    const overlayOpenRef = React.useRef(false)
    // the bars go 5 s after the last touch, playing or paused (P12, 4.6.0: paused they stayed for good)
    const scheduleHide = React.useCallback(() => {
        if (hideTimer.current) clearTimeout(hideTimer.current)
        hideTimer.current = setTimeout(() => {
            // PL1 B2/B3: paused, the bars stay (a tap on a button after a few seconds went to the picture)
            if (!overlayOpenRef.current && playingRef.current && !screenReaderRef.current) setBars(false)
        }, HIDE_DELAY_MS)
    }, [setBars])
    const showBars = React.useCallback(() => {
        setBars(true)
        scheduleHide()
    }, [scheduleHide, setBars])
    const hideBars = React.useCallback(() => {
        if (hideTimer.current) clearTimeout(hideTimer.current)
        setBars(false)
    }, [setBars])
    React.useEffect(() => {
        if (screenReader) showBars()
    }, [screenReader, showBars])
    React.useEffect(() => () => {
        if (hideTimer.current) clearTimeout(hideTimer.current)
    }, [])

    // whether the video played when a finger went down on the time bar
    const playingAtBarTouch = React.useRef(false)
    const barWoken = React.useRef(false)
    const seekTo = React.useCallback((time: number) => {
        const target = clampTime(time, timeRef.current.duration)
        playedRef.current = { played: target, previous: target, seeking: false }
        timeRef.current = { ...timeRef.current, currentTime: target }
        pendingSeek.current = { time: target, at: Date.now() }
        setPosition(target)
        // going back from the end: the next episode no longer starts by itself
        setCountdown(null)
        mpv.current?.seekTo(target).catch(() => {})
    }, [setPosition])
    const seekBy = React.useCallback((seconds: number) => {
        seekTo(seekBase(timeRef.current.currentTime, pendingSeek.current, Date.now()) + seconds)
    }, [seekTo])
    const togglePlay = React.useCallback(() => {
        const { paused, currentTime, duration } = timeRef.current
        if (playsFromStart(paused, currentTime, duration)) {
            // watched again from the start: opening and ending are skipped again
            skippedRef.current.clear()
            seekTo(0)
            mpv.current?.play().catch(() => {})
            return
        }
        mpv.current?.togglePlay().catch(() => {})
    }, [seekTo])

    const flashTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    const flash = React.useCallback((text: string, ms: number) => {
        if (flashTimer.current) clearTimeout(flashTimer.current)
        setMessage(text)
        flashTimer.current = setTimeout(() => setMessage(null), ms)
    }, [])
    React.useEffect(() => () => {
        if (flashTimer.current) clearTimeout(flashTimer.current)
    }, [])

    // ── Tracks ──
    const mkvAudio = info?.mkvMetadata?.audioTracks
    const mkvSubs = info?.mkvMetadata?.subtitleTracks

    const selectAudio = React.useCallback((track: PlayerTrack, remember = true) => {
        setAudioId(track.id)
        mpv.current?.setAudioTrack(track.id).catch(() => {})
        if (remember && mediaId) setTrackMemory(memory => rememberTrack(memory, mediaId, "audio", track))
    }, [mediaId, setTrackMemory])

    const selectSubtitle = React.useCallback((track: PlayerTrack | null, remember = true) => {
        setSubId(track?.id ?? 0)
        // "no", not setSubtitleTrack(-1): -1 is mpv's "auto" and shows the default subtitle again (player-logic mpvTrackValue)
        mpv.current?.setPropertyString("sid", mpvTrackValue(track?.id ?? 0)).catch(() => {})
        // paused, mpv draws the picture anew only after a seek: an ASS line picked now would show up with the next play
        if (track && timeRef.current.paused) setTimeout(() => {
            if (timeRef.current.paused) mpv.current?.seekTo(timeRef.current.currentTime).catch(() => {})
        }, 250)
        if (remember && mediaId) setTrackMemory(memory => rememberTrack(memory, mediaId, "sub", track))
    }, [mediaId, setTrackMemory])

    const offlineFiles = offline?.playback
    // an online stream's separate audio (a source with video and sound apart): the first file is its sound
    const audioFilesKey = JSON.stringify(sourceAudioFiles(info))
    const audioFiles = React.useMemo(() => JSON.parse(audioFilesKey) as { url: string; language: string }[], [audioFilesKey])
    const loadTracks = React.useCallback(async () => {
        const view = mpv.current
        if (!view) return
        const run = beginTrackLoad(trackLoad, episodeKeyRef.current)
        const stillCurrent = () => mpv.current === view && trackLoadCurrent(trackLoad, run, episodeKeyRef.current)
        // A saved episode's own files: its separate audio track (HLS downloads) is the episode's sound, the subtitles
        // are offered like embedded ones
        if (offlineFiles?.audioUrl) await view.addAudio(offlineFiles.audioUrl, "select").catch(() => {})
        for (const [index, track] of audioFiles.entries()) {
            await view.addAudio(track.url, index === 0 ? "select" : "auto", track.language || undefined, track.language || undefined).catch(() => {})
        }
        for (const sub of offlineFiles?.subtitles ?? []) {
            await view.addSubtitle(sub.url, sub.default ? "select" : "auto", sub.label, sub.language).catch(() => {})
        }
        // Subtitle files the server found next to the stream (torrents, Nakama), added without selecting; an online
        // stream's default subtitle is shown unless a preference below says otherwise (web isDefaultSubtitleTrack)
        for (const sub of info?.subtitleTracks ?? []) {
            if (!sub.src) continue
            // only whole addresses (http, file://); a path on a server the app no longer has is left out
            const src = streamFileAddress(sub.src)
            if (!src) continue
            await view.addSubtitle(src, online && sub.default ? "select" : "auto", sub.label, sub.language).catch(() => {})
        }
        if (!stillCurrent()) return
        const list = (await readTrackList(() => view.getTrackList(), stillCurrent))
            .map(toPlayerTrack)
        if (!stillCurrent()) return
        setTracks(list)
        const current = await view.getCurrentTrackIds().catch(() => null)
        if (!stillCurrent()) return
        const memory = mediaId ? trackMemory[String(mediaId)] : undefined
        const audio = pickTrack(list, "audio", memory?.audio, languageList(settings.preferredAudioLanguage), [], memory?.audioTitle)
        const sub = preferredOnlineSubtitle(list, online?.subtitlePreference)
            ?? pickTrack(list, "sub", memory?.sub, languageList(settings.preferredSubtitleLanguage), languageList(settings.preferredSubtitleBlacklist), memory?.subTitle)
        if (audio !== null) {
            setAudioId(audio)
            if (audio !== current?.aid) await view.setAudioTrack(audio).catch(() => {})
        } else setAudioId(current?.aid ?? 0)
        if (!stillCurrent()) return
        if (sub !== null) {
            setSubId(Math.max(0, sub))
            if (sub !== current?.sid) await view.setPropertyString("sid", mpvTrackValue(sub)).catch(() => {})
        } else setSubId(current?.sid ?? 0)
        setTracksReady(true)
    }, [trackLoad, offlineFiles, audioFiles, info?.subtitleTracks, mediaId, trackMemory, settings.preferredAudioLanguage, settings.preferredSubtitleLanguage,
        settings.preferredSubtitleBlacklist, online])

    // ── Translate subtitles: a translated track is an extra subtitle file in mpv (use-subtitle-translation) ──
    const refreshTracks = React.useCallback(async () => {
        const view = mpv.current
        if (!view) return []
        const list = (await view.getTrackList().catch(() => [])).map(toPlayerTrack)
        if (mpv.current === view) setTracks(list)
        return list
    }, [])
    const translationSources = React.useMemo(() => ({
        mkvSubs,
        // the server's MP4 text tracks (mpv shows them from the file itself, in the same order)
        embeddedContents: (info?.subtitleTracks ?? []).filter(sub => !sub.src && !!sub.content).map(sub => sub.content ?? ""),
        // the files loadTracks adds, in its order
        externalFiles: [
            ...(offlineFiles?.subtitles ?? []).map(sub => ({ label: sub.label, url: sub.url })),
            ...(info?.subtitleTracks ?? []).filter(sub => !!sub.src).flatMap(sub => {
                const url = streamFileAddress(sub.src ?? "")
                return url ? [{ label: sub.label, url }] : []
            }),
        ],
    }), [mkvSubs, info?.subtitleTracks, offlineFiles])
    const translation = useSubtitleTranslation({
        mpv,
        sessionKey: source ? `${info?.id ?? ""}|${viewKey}` : null,
        tracks,
        subId,
        tracksReady,
        selectSubtitle,
        refreshTracks,
        positionMs: () => timeRef.current.currentTime * 1000,
        sources: translationSources,
    })

    // A subtitle picked in the menu: its "Subtitles" page and its "Languages" page
    const pickSubtitle = (track: PlayerTrack | null) => {
        // a translation is no language to remember for the next episode
        if (track && translation.translatedIds.has(track.id)) {
            selectSubtitle(track, false)
            return
        }
        if (track?.id !== subId) translation.onPick()
        selectSubtitle(track)
        // online streams also keep the web's per-anime subtitle preference (onSubtitlePreferenceChange)
        onlineEvents?.current?.subtitle(track ? { language: track.lang, label: track.title } : null)
    }

    // Subtitle look, applied on every load (a new view of a refreshed online stream), on every track change and whenever
    // it changes (sizes need a loaded file in mpv): the "Subtitle styles" for an ASS track, the "Caption style" for a plain
    // one (player-menu-logic subtitleLookProperties).
    // The settings' picture fit, subtitle delay and "Stronger colours" go along (2.0.32 "Picture", "Delay", "Player
    // appearance", here as mpv properties).
    // The sheet "Subtitles & audio" of an upright screen (player-window-layout menuWindow) covers the middle: until it closes
    // the whole picture stands above it, without the bars, so every change to the subtitle can be seen
    const sheetOpen = menuOpen && menuPage === "languages" && window.width <= window.height && !mini && !pip
    const chosenFit = useAtomValue(vc_videoFitAtom)
    const videoFit = sheetOpen && !box ? "contain" : chosenFit
    const subtitleDelay = settings.subtitleDelay ?? 0
    const strongerColours = useAtomValue(vc_beautifyImageAtom)
    const playingSub = tracks.find(track => track.type === "sub" && track.id === subId)
    const playingSubKind = subtitleKind(playingSub?.codec)
    const playingSubStyles = assStyleCount(mkvSubs?.find(track => track.number === mpvIdToMkvNumber(mkvSubs, subId))?.codecPrivate)
    // the picture in the frame the player stands in: the subtitles' size and place count by it, not by the window
    const [aspect, setAspect] = React.useState(16 / 9)
    const frame = pip || mini ? null : box ? box.geometry.content : window
    const areaWidth = frame?.width ?? 0
    const areaHeight = frame?.height ?? 0
    const picture = React.useMemo(() => pictureArea({ width: areaWidth, height: areaHeight, aspect, fit: videoFit }), [areaWidth, areaHeight, aspect, videoFit])
    const pictureHeight = areaHeight > 0 ? picture.height : null
    // sub-pos counts by the frame, which the zoomed picture's own height is smaller than (assSubtitlePos)
    const posShare = videoFit === "cover" && areaHeight > 0 ? picture.height / areaHeight : 1
    // low in the picture everywhere, moved by the setting "Height"; the shown bars lift them (barsSubMargin below)
    const subMargin = restingSubtitleMargin(settings.subtitleHeight ?? 0)
    // the size mpv draws the lines with, null while the track keeps its own style
    const subFontSize = React.useMemo(() => {
        const size = subtitleLookProperties(settings, playingSubKind, playingSubStyles, undefined, undefined, pictureHeight).find(([name]) => name === "sub-font-size")
        return size ? Number(size[1]) : null
    }, [settings, playingSubKind, playingSubStyles, pictureHeight])
    const applySubtitleStyle = React.useCallback(() => {
        const look = subtitleLookProperties(settings, playingSubKind, playingSubStyles, subMargin, undefined, pictureHeight, posShare)
        for (const [name, value] of [...look, ...pictureFitProperties(videoFit), ["sub-delay", String(subtitleDelay)],
            ...colourProperties(strongerColours, settings.videoEnhancement)]) {
            mpv.current?.setPropertyString(name, value).catch(() => {})
        }
    }, [settings, playingSubKind, playingSubStyles, subMargin, pictureHeight, posShare, videoFit, subtitleDelay, strongerColours])
    React.useEffect(() => {
        if (loaded) applySubtitleStyle()
    }, [loaded, applySubtitleStyle])

    // ── Skip segments: the file's chapters, else AniSkip, then IntroDB where AniSkip has nothing ──
    const segments = React.useMemo<SkipSegment[]>(() => {
        const chapters = info?.mkvMetadata?.chapters ?? []
        if (chapters.length && duration > 1) {
            const list = chapters.slice().sort((a, b) => a.start - b.start).map((c, i, all) => ({
                label: c.text || null,
                start: c.start,
                end: c.end || all[i + 1]?.start || duration,
            }))
            return getSkipChapters(list, preferences.skipPatterns).map(c => ({ start: c.start, end: c.end, label: c.label ?? "Chapter" }))
        }
        const extra = introDbSegmentsOf(introDbData, duration)
            .map(s => (s.label === "Recap" ? { ...s, label: t("Recap", "Rückblick") } : s))
        return mergeSkipSegments(aniSkipSegments(skipData, duration), extra)
    }, [info?.mkvMetadata?.chapters, duration, skipData, introDbData, preferences.skipPatterns, t])
    // the time bar in chapters, openings/endings in amber while "Mark skippable parts" is on (2.0.32 Player appearance)
    const highlightSkips = useAtomValue(vc_highlightOPEDChaptersAtom)
    const barPieces = React.useMemo(() => timeBarPieces(duration, (info?.mkvMetadata?.chapters ?? []).map(c => c.start), segments),
        [duration, info?.mkvMetadata?.chapters, segments])
    const skipSegment = usePlayerTime(timeStore, time => activeSkipSegment(segments, time.position))
    // the silent reset of a new episode reaches the time's readers after the commit
    React.useLayoutEffect(() => timeStore.notify(), [playbackId, timeStore])

    React.useEffect(() => {
        if (!skipSegment || !autoSkip || skippedRef.current.has(skipSegment.start)) return
        skippedRef.current.add(skipSegment.start)
        seekTo(skipSegment.end)
        flash(t(`Skipped ${skipSegment.label}`, `${skipSegment.label} übersprungen`), 1000)
    }, [skipSegment, autoSkip, seekTo, flash, t])

    // ── Auto next countdown and sleep timer ──
    // Progress re-renders several times a second; the timers below depend only on their own value so they keep running
    // an episode switch is the user's (button, remote, auto next): it plays on load whatever "Auto play" says
    const switchEpisode = (which: "next" | "previous") => {
        askPlayOnLoad()
        playlist.playEpisode(which)
    }
    const playNext = React.useEffectEvent(() => {
        if (!closingRef.current) switchEpisode("next")
    })
    React.useEffect(() => {
        if (countdown === null) return
        const timer = setTimeout(() => {
            const next = countdownTick(countdown)
            setCountdown(next.seconds)
            if (next.play) playNext()
        }, 1000)
        return () => clearTimeout(timer)
    }, [countdown])

    const sleepTimerFired = React.useEffectEvent(() => {
        mpv.current?.pause().catch(() => {})
        // nothing starts after it: neither the episode that still loads nor the next one
        playOnLoad.current = false
        setCountdown(null)
        setSleepTimer(null)
        toast.info(t("Sleep timer: paused", "Sleep-Timer: pausiert"))
    })
    const sleepTimerRead = React.useRef(false)
    React.useEffect(() => {
        const opened = !sleepTimerRead.current
        sleepTimerRead.current = true
        if (typeof sleepTimer !== "number") return
        if (opened && sleepTimerExpired(sleepTimer, Date.now())) {
            setSleepTimer(null)
            return
        }
        const timer = setTimeout(() => sleepTimerFired(), Math.max(sleepTimer - Date.now(), 0))
        return () => clearTimeout(timer)
    }, [sleepTimer, setSleepTimer])

    const handleEnded = () => {
        if (endedRef.current) return
        // a stream the demuxer gave up on: an error (the online stream tries the next server/provider), never the end of
        // the episode with auto next
        if (endedEarly(playedRef.current.played, timeRef.current.duration)) {
            const error = endedEarlyText(kind, t)
            events.error(error)
            if (onlineEvents?.current) onlineEvents.current.error(error)
            else setVideoError(error)
            return
        }
        endedRef.current = true
        events.ended(autoNext)
        saveOffline(0, true, true)
        switch (endAction(sleepTimer, autoNext, playlist.hasNextEpisode, closingRef.current)) {
            case "stop-sleep":
                setSleepTimer(null)
                toast.info(t("Sleep timer: stopped after this episode", "Sleep-Timer: nach dieser Folge gestoppt"))
                break
            case "countdown":
                setCountdown(AUTO_NEXT_SECONDS)
                break
            case "play-next":
                switchEpisode("next")
                break
        }
    }

    // ── Fullscreen ↔ small (box/mini), PiP, close ──
    // the bottom-right button, Back and a tap on the mini player (player-chrome placeStep): the frame moves, the stream plays
    // on (no remount of the mpv view); the box of a mini player that came from it is on its anime page, which opens again
    const showBoxNext = React.useRef(false)
    const movePlace = (event: PlaceEvent) => {
        const step = placeStep(view, place.origin, event)
        if (!step.handled) return false
        if (leaving) return true
        setMenuOpen(false)
        rotatedRef.current = false
        if (step.small && leavesUnderCover(view, isTablet, landscape)) {
            // the turn follows once the bars are gone (the effect below); a fullscreen the hand turned in goes upright too
            // and holds there until the phone is upright
            turnBack.current = true
            setLeaving(true)
            return true
        }
        if (!step.small) setFullscreen(true)
        showBoxNext.current = !!step.openBoxPage || (step.small && !!boxSlot)
        setSmall(step.small)
        if (step.openBoxPage && mediaId) router.push(`/entry?id=${mediaId}`)
        return true
    }
    const toggleFullscreen = () => movePlace({ kind: "size-button" })
    // a phone turns to landscape for fullscreen and upright for the box/mini (only after the app turned it); a tablet
    // keeps its orientation (player-chrome viewTurn)
    React.useEffect(() => {
        // a fullscreen the phone was turned into is not locked: turned upright again it goes back to the box
        if (rotatedRef.current && view === "full") return
        if (view !== "full") return turnForView(view, isTablet)
        return afterFrames(COVER_FRAMES, () => turnForView(view, isTablet))
    }, [view, isTablet])
    // whether the way out turns the window itself (the button, Back) or the hand did
    const turnBack = React.useRef(false)
    React.useEffect(() => {
        if (!leaving || !turnBack.current) return
        turnBack.current = false
        return afterFrames(COVER_FRAMES, () => setVideoFullscreenOrientation(false, false))
    }, [leaving])
    // PL2 A3: turning the phone to landscape while the box plays goes fullscreen, upright again back (player-chrome rotationStep)
    const shownLandscape = React.useRef(landscape)
    React.useEffect(() => afterFrames(1, () => setSeenLandscape(landscape)), [landscape])
    const onTurned = React.useEffectEvent(() => {
        if (shownLandscape.current === landscape) return
        shownLandscape.current = landscape
        // turned back again before the box was there
        if (leaving && landscape && rotatedRef.current) return setLeaving(false)
        const step = leaving ? null : rotationStep(placed, isTablet, landscape, rotatedRef.current)
        if (!step) return
        setMenuOpen(false)
        if (step.small) return setLeaving(true)
        rotatedRef.current = true
        setSmall(false)
        setFullscreen(true)
    })
    React.useLayoutEffect(() => onTurned(), [landscape])
    const reportFullscreen = React.useEffectEvent((on: boolean) => events.fullscreen(on))
    React.useEffect(() => {
        reportFullscreen(fullscreen)
    }, [fullscreen])

    const close = React.useCallback(async () => {
        // a second tap on X while mpv lets go would end the session twice
        if (closingRef.current) return
        const closed = playbackRef.current
        closingRef.current = true
        setCountdown(null)
        setClosing(true)
        setMenuOpen(false)
        hideBars()
        endPlayerOrientation()
        // watched (80 %) when closed: "Delete watched episodes" may take the episode (core/offline/auto-delete.ts)
        if (!endedRef.current) saveOffline(timeRef.current.currentTime, false, offlineWatched(timeRef.current.currentTime, timeRef.current.duration, false))
        // the view may only go once mpv has dropped the surface (else Android's surface teardown waits on the renderer);
        // a mpv thread that hangs must not keep the player on screen
        await Promise.race([mpv.current?.prepareForExit().catch(() => {}), wait(EXIT_WAIT_MS)])
        // another stream took this player's place meanwhile: that one stays open
        if (closed !== undefined && playbackRef.current !== closed) return
        // an episode switch that never came: the next episode opened is a new start
        dropPlayOnLoad()
        events.terminated()
        onClose()
    }, [events, onClose, saveOffline, hideBars, setMenuOpen])
    // The player can also go without close(): another stream takes its place (server stream over an online or saved
    // episode) or the server aborts the start. A fullscreen lock must not outlive it.
    React.useEffect(() => () => {
        endPlayerOrientation()
    }, [])

    const commandsValue: PlayerCommands = {
        getTime: () => timeRef.current,
        pause: () => mpv.current?.pause().catch(() => {}),
        resume: () => mpv.current?.play().catch(() => {}),
        seekTo,
        terminate: () => void close(),
        setAudioTrack: number => {
            const id = mkvNumberToMpvId(mkvAudio, number)
            const track = tracks.find(tr => tr.type === "audio" && tr.id === id)
            if (track) selectAudio(track, false)
        },
        setSubtitleTrack: number => {
            const id = mkvNumberToMpvId(mkvSubs, number)
            if (id === -1) selectSubtitle(null, false)
            const track = tracks.find(tr => tr.type === "sub" && tr.id === id)
            if (track) selectSubtitle(track, false)
        },
        getAudioTrack: () => mpvIdToMkvNumber(mkvAudio, audioId),
        getSubtitleTrack: () => mpvIdToMkvNumber(mkvSubs, subId),
        showMessage: flash,
        isFullscreen: () => fullscreen,
        isPip: () => pip,
        playEpisode: playlist.playEpisode,
    }
    React.useLayoutEffect(() => {
        commands.current = commandsValue
    })

    // ── Gestures on the video (VideoControlInjector.kt) ──
    const gesture = React.useRef<SurfaceGesture | null>(null)
    const tapMemory = React.useRef<TapMemory>(null)
    const singleTap = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    React.useEffect(() => () => {
        if (singleTap.current) clearTimeout(singleTap.current)
    }, [])
    const surface = React.useRef({ width: 0, height: 0 })

    // the HUD and the tap logic hear of a hold afterwards; the speed itself changed on the UI thread already
    const onHoldStart = () => {
        if (gesture.current) gesture.current.kind = "boost"
        setHud({ text: `${BOOST_RATE}x` })
    }
    const onHoldEnd = () => setHud(null)
    // recognised natively: a pan that activates after 450 ms still (it fails on movement before, like the old slop),
    // then stays active while the finger moves; a long press would cancel past 10 px and drop 2x mid-hold
    const hold = usePanGesture({
        activateAfterLongPress: LONG_PRESS_MS,
        onActivate: () => {
            "worklet"
            if (!canHold(pausedOnUi.get())) return
            holding.set(true)
            scheduleOnRN(onHoldStart)
        },
        onFinalize: () => {
            "worklet"
            if (!holding.get()) return
            holding.set(false)
            scheduleOnRN(onHoldEnd)
        },
    })

    const onGrant = (e: GestureResponderEvent) => {
        const { locationX: x, locationY: y, pageX, pageY, timestamp } = e.nativeEvent
        const g: SurfaceGesture = { x, y, side: sideOf(x, surface.current.width), kind: null, moved: false,
            pageX, pageY, last: { y: pageY, t: timestamp }, previous: { y: pageY, t: timestamp } }
        gesture.current = g
    }

    const onMove = (e: GestureResponderEvent) => {
        const g = gesture.current
        if (!g || g.kind === "boost") return
        const { locationX: x, locationY: y, pageX, pageY, timestamp } = e.nativeEvent
        // the box: a vertical drag scrolls the page under it (window coordinates, the box moves with the page)
        if (box) {
            g.previous = g.last
            g.last = { y: pageY, t: timestamp }
            if (!g.kind && isScrollDrag(pageX - g.pageX, pageY - g.pageY)) {
                g.kind = "scroll"
                g.moved = true
                g.pageY = pageY
                box.scroller.begin()
            }
            if (g.kind === "scroll") box.scroller.move(pageY - g.pageY)
            else if (Math.abs(pageX - g.pageX) > 10) g.moved = true
            return
        }
        const dx = x - g.x
        const dyUp = g.y - y
        // a moved finger is no tap and no long press; it changes nothing else
        if (Math.abs(dx) > 10 || Math.abs(dyUp) > 10) g.moved = true
    }

    const onEnd = (e: GestureResponderEvent, cancelled: boolean) => {
        const g = gesture.current
        gesture.current = null
        if (!g) return
        // a hold is no tap; its end (HUD, rate) is the long press gesture's onFinalize
        if (g.kind === "boost") return
        if (g.kind === "scroll") {
            const ms = g.last.t - g.previous.t
            box?.scroller.end(!cancelled && ms > 0 ? (g.last.y - g.previous.y) / ms * 1000 : 0)
            return
        }
        // a swipe or long press never toggles the controls; only a real tap does
        if (cancelled || g.moved) return
        const side = sideOf(e.nativeEvent.locationX, surface.current.width)
        // the touch's own time (ms, same clock for every touch): a busy JS thread does not split a double tap
        const { double, memory } = classifyTap(tapMemory.current, e.nativeEvent.timestamp, side)
        tapMemory.current = memory
        if (singleTap.current) clearTimeout(singleTap.current)
        if (double) {
            const seconds = doubleTapSeekSeconds(side, seekBack, seekForward)
            seekBy(seconds)
            setRipple({ side, text: seconds > 0 ? `+${seconds}` : `${seconds}`, key: Date.now() })
            showBars()
            return
        }
        const wasShown = bars.get()
        singleTap.current = setTimeout(() => {
            if (!wasShown) showBars()
            // a button of the bars was quicker than this tap: what it opened keeps them
            else if (!overlayOpenRef.current) hideBars()
        }, DOUBLE_TAP_MS)
    }

    React.useEffect(() => {
        if (!ripple) return
        const timer = setTimeout(() => setRipple(null), 700)
        return () => clearTimeout(timer)
    }, [ripple])

    // ── Native player events ──
    // Whether mpv plays. expo-mpv's state event can be wrong or missing right after the source is set (S22 + Tablet:
    // play icon and spinner over a playing video), so mpv's own pause flag is read on load and while unsure.
    // ended: the end saves position 0 for an offline episode itself (handleEnded), so a pause there saves nothing
    const applyPlaying = (isPlaying: boolean, ended = false) => {
        if (isPlaying === playingRef.current) return
        playingRef.current = isPlaying
        setPlaying(isPlaying)
        timeRef.current = { ...timeRef.current, paused: !isPlaying }
        pausedOnUi.set(!isPlaying)
        onlineEvents?.current?.playing(isPlaying)
        // the time comes in ticks: a pause between two of them would show up to a second too little
        if (!isPlaying && !ended) mpv.current?.getPlaybackInfo().then(({ position }) => {
            if (playingRef.current || pendingSeek.current || Math.abs(position - timeRef.current.currentTime) > 2) return
            timeRef.current = { ...timeRef.current, currentTime: position }
            setPosition(position)
        }).catch(() => {})
        if (isPlaying) {
            setCountdown(null)
            scheduleHide()
            events.resumed()
        } else {
            playOnLoad.current = false
            showBars()
            events.paused()
            if (!ended) saveOffline(timeRef.current.currentTime, false)
        }
    }
    const syncPlaying = () => {
        mpv.current?.getPlaybackInfo().then(i => applyPlaying(i.isPlaying)).catch(() => {})
    }

    // the frame the controls fill: the window, or the box (r22) with no system insets inside it
    const frameWidth = box ? box.geometry.content.width : window.width
    const edge = box ? { top: 0, bottom: 0, left: 0, right: 0 } : insets
    // --vc-* of media-core-controls.css by the player's width (control-sizes.ts); from 1000dp the tablet's values
    const vc = box ? boxControlSizes(frameWidth, box.geometry.content.height) : controlSizes(window.width)
    const barIcon = box ? Math.max(22, vc.icon) : vc.icon
    const hasVideo = !!source && loaded
    // the spinner comes only when the wait lasts; until then the play button (or the loading picture) stands still
    // an open file has no picture before its first time (paused at its start it reports one too)
    const stalled = buffering || !hasVideo || (!started && !playbackError && !videoError)
    const [slow, setSlow] = React.useState(false)
    // the loading picture stays until the new file's own first picture: mpv's ticks (500 ms) also come before it
    React.useEffect(() => {
        if (!loaded || started) return
        let last: number | null = null
        let pausedAt: number | null = null
        let over = false
        const timer = setInterval(() => {
            mpv.current?.getPlaybackInfo().then(({ position, isPlaying }) => {
                if (over) return
                pausedAt = isPlaying ? null : pausedAt ?? Date.now()
                if (firstPictureShown({ position, last, pausedMs: pausedAt === null ? 0 : Date.now() - pausedAt })) setStarted(true)
                last = position
            }).catch(() => {})
        }, FIRST_PICTURE_MS)
        return () => {
            over = true
            clearInterval(timer)
        }
    }, [loaded, started])
    React.useEffect(() => {
        if (!stalled) return
        const timer = setTimeout(() => setSlow(true), SPINNER_DELAY_MS)
        return () => {
            clearTimeout(timer)
            setSlow(false)
        }
    }, [stalled])
    const spinning = stalled && slow
    const title = playerEpisodeTitle(info?.episode?.displayTitle, progressNumber, t)
    const animeTitle = info?.media?.title?.userPreferred ?? ""

    // ── Cast (phase 7c-2): a file of the device or the core's torrent stream goes to the TV through the core's outlet;
    // online streams and files with headers stay here (castUrl null, the panel still follows a cast found running) ──
    const castUrl = playerCastUrl(source, { online: !!online, headers: fileHeaders })
    const pauseLocal = React.useCallback(() => {
        mpv.current?.pause().catch(() => {})
    }, [])
    const resumeLocal = React.useCallback((seconds: number | null, play: boolean) => {
        if (seconds !== null) seekTo(seconds)
        if (play) mpv.current?.play().catch(() => {})
    }, [seekTo])
    const playerCast = usePlayerCast({
        castUrl, ready: tracksReady, title: castTitle(animeTitle, title),
        artwork: info?.episode?.episodeMetadata?.image || info?.media?.coverImage?.large || "",
        playing, positionMs: () => timeRef.current.currentTime * 1000, pauseLocal, resumeLocal,
    })
    const castPill = !mini && playerCast.casting && !playerCast.open

    // Back (r22, player-chrome placeStep): open menus first; fullscreen becomes small (box or mini) and plays on; in the box
    // or the mini player Back is the page's.
    // React Native asks the listener registered last first. Fullscreen turns the phone, and a page listener that registers
    // again on the new window size (the cover flight's, CoverFlightHost after this player in the layout) came before this
    // one: Back went to the page behind the player (S22 4.3.1: "Back does nothing", the next one landed on Home). So this
    // listener registers after everything of the commit that turned it (and again on each turn); menus and sheets opened
    // later still answer first, and an open one is passed on here.
    // The cast sheet has no Back of its own in the box either: after a turn the page behind it answered (VT2-1)
    const onBack = React.useEffectEvent(() => {
        if (playerCast.open) {
            playerCast.setOpen(false)
            return true
        }
        return movePlace({ kind: "back", overlayOpen: menuOpen })
    })
    const takesBack = fullscreen || playerCast.open
    // while a menu, sheet or panel is open the bars stay; once it closes their 5 s start again
    const overlayOpen = menuOpen || playerCast.open
    const hideAfterOverlay = React.useEffectEvent(() => {
        if (bars.get()) scheduleHide()
    })
    React.useEffect(() => {
        overlayOpenRef.current = overlayOpen
        if (!overlayOpen) hideAfterOverlay()
    }, [overlayOpen])
    React.useEffect(() => {
        if (!takesBack) return
        let sub: { remove: () => void } | null = null
        const timer = setTimeout(() => {
            sub = BackHandler.addEventListener("hardwareBackPress", () => onBack())
        }, 0)
        return () => {
            clearTimeout(timer)
            sub?.remove()
        }
    }, [takesBack, window.width, window.height])
    const errorText = playbackError ?? videoError
    // the reason in the user's words; errorText itself stays the reason (suggestsOtherTorrent reads it)
    const errorShown = errorText ? playerErrorText(errorText, kind, t) : null
    // a server stream that is or may become a torrent stream (before "watch" the kind is not known): its state is shown
    const torrentStream = !offline && !online && (!info || info.streamType === "torrent")
    const pickAnotherTorrent = usePickAnotherTorrent()
    // a torrent that broke off, or one that cannot start for want of sharers or of the episode; a debrid stream has its own list
    const offerTorrents = torrentStream && failedStart?.kind !== "debrid" && (!!info || suggestsOtherTorrent(errorText))
    const retryBy = retryWay({ online: !!online, pageGone: !!online?.pageGone, hasUrl: !!info?.streamUrl, failedStart: !!failedStart, episodeKnown: !!mediaId })
    const canRetry = retryBy !== null
    const setPlayRequest = useSetAtom(playRequestAtom)
    const tryAgain = () => {
        if (retryBy === "reopen" && online && mediaId) {
            setPlayRequest({ mediaId, episode: online.params.episodeNumber, view: "onlinestream", opening: true })
            const onItsPage = mini && routeRef.current.pathname === "/entry" && routeRef.current.id === String(mediaId)
            if (!onItsPage) router.push(`/entry?id=${mediaId}&tab=onlinestream`)
            if (fullscreen) toggleFullscreen()
            return
        }
        // a stream that did not start has no address yet: its error stays until the core announces the new start
        if (!info && failedStart) {
            onRestart?.()
            serverPlaylist.restart(failedStart)
            return
        }
        // a broken stream's time can stand at its end: how far it really played counts
        const opened = ofOpenEpisode(openedId.current, info?.id)
        const at = opened ? playedRef.current.played || startPosition : startPosition
        askPlayOnLoad(playEpisodeKey(mediaId, progressNumber))
        openedId.current = undefined
        pendingSeek.current = null
        playedRef.current = { played: 0, previous: 0, seeking: false }
        endedRef.current = false
        playingRef.current = false
        playOnLoad.current = true
        setVideoError(null)
        setLoaded(false)
        setStarted(false)
        setPlaying(false)
        setBuffering(true)
        setTracksReady(false)
        if (onlineEvents?.current) {
            onlineEvents.current.retry(opened ? at : undefined)
            return
        }
        onClearError?.()
        setRetry(previous => ({ count: previous.count + 1, at }))
    }

    // PL2 performance: showing and hiding the bars is only their opacity, on the UI thread (no scale, no layout)
    // PL4 1: the faded bars draw from a hardware layer (renderToHardwareTextureAndroid), so a fade frame only blends it; without
    // it every frame re-rasterised each icon path (about 19 DrawAtlasPathOp a frame, slow issue draw commands)
    // a landscape phone's menu needs the picture free: bars and centre fade out under it, the tablet keeps them
    const upright = window.height > window.width
    const menuCovers = settling || sheetOpen || (menuOpen && !box && !isTablet && !upright)
    const fadeStyle = useAnimatedStyle(() => {
        const on = menuCovers ? 0 : barsOn.get()
        return { opacity: withTiming(on, { duration: reduceMotion ? 0 : on ? BAR_IN_MS : BAR_OUT_MS, easing: BAR_EASE }) }
    }, [reduceMotion, menuCovers])
    const pop = reduceMotion ? undefined : POP_IN
    const unpop = reduceMotion ? undefined : POP_OUT

    // the box has no screen edges inside it: its bars sit at its own edges (2.0.x inline: [data-vc-inline="true"])
    const fillsScreen = !!box || landscape
    const barFadeTop = box ? BOX_BAR_FADE : 24
    // the scrub time stands over the row inside this layer, which cuts off what leaves it
    const barFadeBottom = 28
    // an upright phone in fullscreen: the labelled buttons have a row of their own under the title
    const pillRow = fullscreen && window.width < 560
    const barHeight = barsHeight(frameWidth, !mini && !box, edge.bottom)
    const topBarHeight = topPad(frameWidth, fillsScreen, edge.top) + vc.button + (pillRow ? PILL_GAP + PILL_HEIGHT : 0)

    // the labelled buttons, all in the picture (control-sizes headerPills); a small card has only the languages and the
    // settings, its title stands on the page and the menu has the rest
    const smallCard = !!box && frameWidth < 560
    const manyQualities = (online?.qualities?.length ?? 0) > 1
    const qualityNow = runningQuality(online?.quality, online?.qualityTexts)
    const qualityText = !smallCard && manyQualities ? qualityNow ?? t("Quality", "Qualität") : null
    const speedText = `${Number(speed.toFixed(2))}x`
    const languagesText = t("Subtitles & audio", "Untertitel & Ton")
    const settingsText = t("Settings", "Einstellungen")
    const barRoom = frameWidth - edge.left - edge.right - vc.padX * 2
    const headRoom = barRoom - vc.button - PILL_GAP
    const rowTexts = { languages: languagesText, quality: qualityText, speed: smallCard ? null : speedText }
    const headWords = headerPills({
        room: headRoom, title: !smallCard, fontScale: window.fontScale,
        texts: pillRow ? { languages: null, quality: null, speed: null, settings: settingsText } : { ...rowTexts, settings: settingsText },
    })
    const rowWords = pillRow ? headerPills({ room: barRoom, title: false, texts: { ...rowTexts, settings: null }, fontScale: window.fontScale }) : headWords
    const inPicture = { quality: qualityText !== null, speed: !smallCard }

    const pillButtons = <>
        <PillButton icon={Captions} label={languagesText} text={rowWords.languages ? languagesText : null} disabled={!hasVideo} onPress={button => openMenu("languages", button)} />
        {qualityText !== null && (
            <PillButton icon={Film} label={`${t("Quality", "Qualität")} ${qualityNow ?? ""}`.trim()} text={rowWords.quality ? qualityText : null} disabled={!source} onPress={button => openMenu("quality", button)} />
        )}
        {!smallCard && <PillButton icon={Gauge} label={`${t("Speed", "Tempo")} ${speedText}`} text={speedText} onPress={button => openMenu("speed", button)} />}
    </>

    // the centre row: the online page has its own episode arrows over the card, every other card keeps them here
    const episodeButtons = (fullscreen || owner !== "online") && (playlist.hasPreviousEpisode || playlist.hasNextEpisode)
    const skipText = (label: string) => t(`Skip ${label}`, `${label} überspringen`)
    const skipShort = t("Skip", "Überspringen")
    const autoText = t("Auto skip", "Auto überspringen")
    const autoTextShort = t("Auto", "Auto")
    const skipWidth = (text: string) => textRoom(text, smallCard ? 13 : 14, window.fontScale) + (smallCard ? 26 : 34)
    const rowGap = centreGap(vc, episodeButtons, frameWidth)

    // Skip opening/ending: by itself for eight seconds when the part begins, then with the bars
    const skipRowOn = countdown === null && !errorText && !mini && !pip
    const skipPart = !autoSkip && skipRowOn ? skipSegment : null
    const skipAlone = useSkipAlone(skipPart, playing)
    // "Auto skip" at the right end of the same row, only with the bars and where the episode has a part to skip
    const autoShown = skipRowOn && segments.length > 0
    const skipFull = skipWidth(skipText(skipPart?.label ?? ""))
    const autoWidth = (text: string) => skipWidth(text) + AUTO_SWITCH + 8
    const skipLabels = skipRow({ room: barRoom, smallCard, skipLong: skipPart ? skipFull : 0, autoLong: autoWidth(autoText), autoShort: autoWidth(autoTextShort) })
    const skipBottom = barHeight + (box ? 0 : 4)
    const skipHeight = box ? BOX_SKIP_HEIGHT : SKIP_HEIGHT
    // a long subtitle line wraps between the two while the bars are shown
    const subMarginX = sideSubtitleMargin({
        picture, frameWidth, aspect, cover: videoFit === "cover",
        side: Math.max(skipPart ? edge.left + vc.padX + (skipLabels.skipShort ? skipWidth(skipShort) : skipFull) : 0,
            autoShown ? edge.right + vc.padX + autoWidth(skipLabels.autoShort ? autoTextShort : autoText) : 0),
    })

    // on a small card that width breaks a line into three, which would reach the play button: smaller while the bars are shown
    const subNarrow = smallCard && playingSubKind === "text" && subFontSize !== null && narrowSubtitle(subMarginX)
    const subScale = subNarrow && subFontSize !== null ? narrowSubtitleScale({ picture, bars: barHeight, play: vc.play, fontSize: subFontSize }) : 1
    // PL1: with the bars shown the subtitle line goes over the bottom row, down again when they fade; a picture that ends
    // over the bar keeps its line. Picture in picture and the mini player show no bars
    const barsSubMargin = (box || fullscreen) && !pip
        ? barsSubtitleMargin({
            picture, resting: subMargin, bars: barHeight, play: box ? vc.play : undefined,
            fontSize: subFontSize === null ? null : subFontSize * subScale, lines: subNarrow ? NARROW_SUB_LINES : undefined,
        }) : null

    // the skip button alone on the small card stands where the lines are: they go over it while it stands there
    const skipSubMargin = subMargin !== null && smallCard && skipAlone && !menuOpen
        ? barsSubtitleMargin({ picture, resting: subMargin, bars: skipBottom + skipHeight, fontSize: subFontSize }) : null

    // Only the place, set when the bars change (never per frame); after applySubtitleStyle, which sets the resting one. An
    // ASS track moves by sub-pos, which leaves its signs where they are
    React.useEffect(() => {
        if (!loaded || barsSubMargin === null) return
        const place = (margin: number, side: number, scale: number) => {
            const [name, value] = playingSubKind === "ass" ? ["sub-pos", assSubtitlePos(margin, posShare)] as const : ["sub-margin-y", Math.round(margin)] as const
            mpv.current?.setPropertyString(name, String(value)).catch(() => {})
            if (playingSubKind !== "ass") mpv.current?.setPropertyString("sub-margin-x", String(side)).catch(() => {})
            if (playingSubKind === "text") mpv.current?.setPropertyString("sub-scale", String(scale)).catch(() => {})
        }
        const raised = () => bars.get() && !menuCovers
        const follow = () => raised() ? place(barsSubMargin, subMarginX, subScale) : place(skipSubMargin ?? subMargin, SUB_MARGIN_X, 1)
        if (raised() || skipSubMargin !== null) follow()
        const stop = bars.subscribe(follow)
        return () => {
            stop()
            if (raised() || skipSubMargin !== null) place(subMargin, SUB_MARGIN_X, 1)
        }
    }, [bars, barsSubMargin, skipSubMargin, subMarginX, subScale, menuCovers, loaded, subMargin, playingSubKind, posShare, applySubtitleStyle])

    // the picture above the open sheet: in fullscreen mpv moves it in its frame, the card's page scrolls to it
    const pictureAlign = sheetOpen && fullscreen ? sheetPictureAlign(window.height, picture.height, Math.max(SHEET_PICTURE_TOP, insets.top)) : 0
    React.useEffect(() => {
        if (loaded) mpv.current?.setPropertyString("video-align-y", String(pictureAlign)).catch(() => {})
    }, [loaded, pictureAlign])
    const scrollBoxTo = (top: number) => {
        if (!boxSlot) return
        const { clip, box: at } = boxFrame(boxSlot.geometry, boxScroll.get())
        const { scroller } = boxSlot
        scroller.begin()
        scroller.move(Math.max(clip.top, top) - clip.top - at.top)
        // the move is applied with the next frame, an end in the same one would drop it
        requestAnimationFrame(() => scroller.end(0))
    }
    const showBoxOverSheet = React.useEffectEvent(() => scrollBoxTo(Math.max(SHEET_PICTURE_TOP, insets.top)))
    const boxSheet = sheetOpen && !!box
    React.useEffect(() => {
        if (boxSheet) showBoxOverSheet()
    }, [boxSheet])
    // Out of fullscreen and from the mini player the video must be on screen: the page may stand at another place. Once the
    // turn and the page's own scroll are done (anime-entry-page), and only when the user asked for the card
    const showMovedBox = React.useEffectEvent(() => {
        if (!showBoxNext.current || !boxSlot) return
        showBoxNext.current = false
        if (!sheetOpen && !boxInView(boxSlot.geometry, boxScroll.get())) scrollBoxTo(insets.top)
    })
    // the way out ends: the box is brought into view under the cover, then page, bar and box show in one step
    const uncover = React.useEffectEvent(() => {
        rotatedRef.current = false
        showBoxNext.current = false
        setLeaving(false)
        setSmall(true)
        setFullscreen(false)
    })
    // measured on the page as it is now; its small moves afterwards (insets) do not hold the cover longer
    const slotReady = !!boxSlot && boxSlot.pageWidth === boxPageWidth(window.width, window.height)
    const bringBox = React.useEffectEvent(() => {
        if (boxSlot && !boxInView(boxSlot.geometry, boxScroll.get())) scrollBoxTo(insets.top)
    })
    React.useEffect(() => {
        if (!leaving) return
        let cancel = () => {}
        const timer = setTimeout(() => {
            bringBox()
            cancel = afterFrames(COVER_FRAMES, () => uncover())
        }, coverWaitMs(true, landscape))
        return () => {
            clearTimeout(timer)
            cancel()
        }
    }, [leaving, landscape, slotReady])
    const inBox = !!box
    React.useEffect(() => {
        if (!inBox) return
        const timer = setTimeout(() => showMovedBox(), BOX_SETTLE_MS)
        return () => clearTimeout(timer)
    }, [inBox])

    // Mini player (player-chrome miniFrame): a bar above the phone's navigation bar, 2.0.33's card beside the tablet's rail
    const navBar = useNavBarHeight()
    const miniBox = miniFrame({ width: window.width, rail: showsRail(isTablet, window), navBar, insets })
    // One tree in every place (the mpv view is never remounted): the outer frame clips, the body carries the picture and
    // the controls. Full: both fill the window above everything. Box: the outer frame is the page's scroll area (clip), the
    // body the box, moved with the page's scroll on the UI thread. Mini: the card.
    const boxStatic = box ? boxFrame(box.geometry, 0) : null
    // turned: until the box is measured on the page as it is now, the player waits beside the window (moved, not hidden:
    // a SurfaceView ignores opacity)
    const boxClip = box && boxStatic
        ? box.pageWidth === boxPageWidth(window.width, window.height) ? boxStatic.clip : { ...boxStatic.clip, left: -2 * Math.max(window.width, window.height) }
        : null
    // Two frames on the same spot: the picture and the controls. The picture's frame never takes a zIndex: Fabric orders
    // siblings by zIndex, so a zIndex that comes and goes moves the native view (remove + insert), which takes the mpv
    // SurfaceView off the window – mpv drops its surface and the UI thread waits (240 ms in one frame per switch).
    // Full: the picture rises above the bar and the rail by elevation only (Android draws by Z), the controls take the
    // zIndex (touches go by child order) and the higher elevation, so they stay over the picture.
    // Elevation also casts a shadow (Android spot shadow, ~19 % black): the controls frame is drawn after the picture, so its
    // shadow lay on the video as grey bars at the top and bottom (4.5.1, S22). Both frames rise by Z only, without a shadow.
    // glass (package 4b): the mini player is level A glass (nothing is blurred over the video)
    const miniGlass = useGlass().on
    const miniOuter = { position: "absolute" as const, right: miniBox.right, bottom: miniBox.bottom, ...miniBarSpan(miniBox, window), height: miniBox.height, borderRadius: 14, overflow: "hidden" as const }
    const fill = { position: "absolute" as const, left: 0, top: 0, right: 0, bottom: 0 }
    const pictureOuterStyle = mini
        ? { ...miniOuter, backgroundColor: miniGlass ? "transparent" : colors.smSurfaceRaised }
        : boxClip
            ? { position: "absolute" as const, ...boxClip, overflow: "hidden" as const }
            : { ...fill, ...SHAPED_ROW, backgroundColor: "#000", elevation: 50, shadowColor: "transparent" }
    const controlsOuterStyle = mini
        ? miniOuter
        : boxClip
            ? { position: "absolute" as const, ...boxClip, overflow: "hidden" as const }
            : { ...fill, zIndex: 50, elevation: 51, shadowColor: "transparent" }
    const bodyStyle = boxStatic
        ? { position: "absolute" as const, left: boxStatic.box.left, top: 0, width: boxStatic.box.width, height: boxStatic.box.height }
        : fill
    const keepsShape = !pip && pictureKeepsShape({ full: fullscreen, isTablet, settled, landscape, fit: videoFit, aspect })
    // the frame has no strip of its own for mpv to move the picture in (pictureAlign), so on a tablet the frame moves
    const shaped = isTablet && pictureAlign ? [SHAPED, { top: pictureAlign * (window.height - picture.height) / 2 }] : SHAPED
    const geometry = box?.geometry ?? null
    const pictureMotion = useAnimatedStyle(() => {
        if (!geometry) return { transform: [{ translateY: 0 }] }
        return { transform: [{ translateY: boxFrame(geometry, boxScroll.value).box.top }] }
    }, [geometry])
    const bodyMotion = useAnimatedStyle(() => {
        if (!geometry) return { transform: [{ translateY: 0 }] }
        return { transform: [{ translateY: boxFrame(geometry, boxScroll.value).box.top }] }
    }, [geometry])
    // the picture keeps square corners (a SurfaceView ignores rounding), so in the mini player it sits inside the card's padding
    const videoStyle = mini
        ? { position: "absolute" as const, left: MINI_BAR.pad, top: MINI_BAR.pad, width: miniBox.video.width, height: miniBox.video.height, backgroundColor: "#000" }
        : fill

    return (<>
        <View collapsable={false} pointerEvents="none" style={pictureOuterStyle}>
        {mini && <GlassFill surface="miniPlayer" flat shape={{ borderRadius: 14 }} />}
        <Animated.View collapsable={false} style={[keepsShape ? shaped : bodyStyle, boxStatic ? { backgroundColor: "#000" } : null, pictureMotion]}>
            {playing && <KeepScreenOn />}

            <AnimatedMpvView
                player={mpv}
                // an online stream whose source was refreshed can come back with the same URL: a new view loads it again
                key={viewKey}
                style={videoStyle}
                source={source}
                startPosition={startPosition}
                animatedProps={mpvRate}
                volume={mpvVolume(volume, volumeBoost)}
                muted={muted}
                hwdec={hwdec}
                videoOutput={videoOutput}
                showNotificationControls={!!source}
                metadata={{
                    title: title || animeTitle,
                    artist: animeTitle,
                    artwork: info?.media?.coverImage?.large ?? info?.media?.coverImage?.medium ?? "",
                    ...sessionQueue(playlist.hasNextEpisode, playlist.hasPreviousEpisode),
                }}
                // lock screen, notification and headset next/previous: the same as the bar buttons
                onRemoteCommand={({ nativeEvent }) => {
                    const which = remoteEpisode(nativeEvent.command, playlist.hasNextEpisode, playlist.hasPreviousEpisode)
                    if (which) switchEpisode(which)
                }}
                pictureInPictureEnabled={canEnterPip(casting, hasVideo) && view !== "mini"}
                onPictureInPictureChange={({ nativeEvent }) => {
                    pipRef.current = nativeEvent.isActive
                    setPip(nativeEvent.isActive)
                    setAppLockPictureInPicture(nativeEvent.isActive)
                    // back from picture in picture: the bars show where it stands now
                    if (!nativeEvent.isActive) setPosition(timeRef.current.currentTime)
                    events.pip(nativeEvent.isActive)
                }}
                onLoad={({ nativeEvent }) => {
                    // until the first tick the time is the place the file opens at, else 0 could be saved over it
                    const opensAt = openedId.current === info?.id ? timeRef.current.currentTime : startPosition
                    openedId.current = info?.id
                    setLoaded(true)
                    if (nativeEvent.width > 0 && nativeEvent.height > 0) setAspect(nativeEvent.width / nativeEvent.height)
                    setBuffering(false)
                    // "Auto play" only decides for the card on a page (PL1 A2: an episode there started without a tap);
                    // fullscreen and an episode switch the user asked for play on load
                    const asked = takePlayOnLoad(playEpisodeKey(mediaId, progressNumber))
                    const start = loadStart(autoPlay || asked || view === "full", playOnLoad.current, !!online?.startPaused)
                    playOnLoad.current = false
                    if (start === "pause") void mpv.current?.pause().then(syncPlaying).catch(() => {})
                    else if (start === "play") void mpv.current?.play().then(syncPlaying).catch(() => {})
                    else syncPlaying()
                    setDuration(nativeEvent.duration)
                    timeRef.current = { ...timeRef.current, currentTime: opensAt, duration: nativeEvent.duration }
                    loadEvents.opened()
                    onlineEvents?.current?.loaded()
                    applySubtitleStyle()
                    void loadTracks()
                }}
                onPlaybackStateChange={({ nativeEvent }) => {
                    const { state } = nativeEvent
                    applyPlaying(isPlayingState(state, nativeEvent.isPlaying), state === "ended")
                    endedRef.current = stillEnded(endedRef.current, state)
                    if (state === "ended" && ofOpenEpisode(openedId.current, info?.id)) handleEnded()
                }}
                onProgress={({ nativeEvent }) => {
                    // a late one of the last file does not count
                    if (!ofOpenEpisode(openedId.current, info?.id)) return
                    const { position: p, duration: d, bufferedPosition } = nativeEvent
                    timeRef.current = { ...timeRef.current, currentTime: p, duration: d }
                    // the seek landed: from here mpv's own time counts again
                    if (pendingSeek.current && Math.abs(p - pendingSeek.current.time) < 1) pendingSeek.current = null
                    // in picture in picture too: no bars are mounted there to redraw, but "Auto skip" reads this time
                    timeStore.set(seekSettling(pendingSeek.current, p) ? { buffered: bufferedPosition } : { position: p, buffered: bufferedPosition })
                    if (d > 0 && d !== duration) setDuration(d)
                    onlineEvents?.current?.time(p)
                    if (offline && Math.abs(p - savedAtRef.current) >= OFFLINE_SAVE_EVERY_S) saveOffline(p, false)
                    // progress only ticks while mpv plays; a missed state event is caught up here
                    if (!playingRef.current) syncPlaying()
                    // a seek (also from the lock screen, which bypasses seekTo) lands where it lands
                    const track = playedRef.current
                    const played = track.seeking ? p : playedPosition(track.played, track.previous, p)
                    playedRef.current = { played, previous: p, seeking: false }
                    if (shouldSendCompleted(completedRef.current, played, d)) {
                        completedRef.current = true
                        events.completed()
                        // a saved episode counts for the list now, not only when it stops; it is deleted only then
                        saveOffline(p, false, true, true)
                    }
                }}
                onBuffer={({ nativeEvent }) => setBuffering(nativeEvent.isBuffering)}
                onSeek={() => {
                    playedRef.current = { ...playedRef.current, seeking: true }
                    events.seeked()
                }}
                onError={({ nativeEvent }) => {
                    events.error(nativeEvent.error)
                    // an online stream first tries a fresh source, another server, then the next provider (cycler);
                    // the page shows its own error once nothing is left
                    if (onlineEvents?.current) onlineEvents.current.error(nativeEvent.error)
                    else setVideoError(nativeEvent.error)
                }}
            />
        </Animated.View>
        </View>

        <View collapsable={false} pointerEvents="box-none" style={controlsOuterStyle}>
        <Animated.View collapsable={false} style={[bodyStyle, bodyMotion]}>
            {mini && <RouteProbe intoRef={routeRef} />}
            {mini ? (
                <LiveMiniPlayer
                    timeStore={timeStore}
                    duration={duration}
                    frame={miniBox}
                    title={miniPlayerTitle(title, loadingState, errorShown, t)}
                    subtitle={animeTitle}
                    playing={playing}
                    loading={spinning && !errorText}
                    picture={loadingPicture({ started, failed: !!errorText, pip, mini }) ? <EpisodePicture info={pictureInfo} /> : null}
                    error={errorShown}
                    onExpand={() => {
                        // the box's anime page, unless it is the page on screen already (its box is not shown there, e.g.
                        // another tab of it): then fullscreen, so the tap is never without effect
                        const onItsPage = routeRef.current.pathname === "/entry" && routeRef.current.id === String(mediaId)
                        movePlace({ kind: "mini-tap", hasBoxPage: !!owner && !!mediaId && !onItsPage })
                        showBars()
                    }}
                    onPlay={() => {
                        // what the button shows is what it does (a toggle could meet a state change on the way)
                        if (miniPlayCommand(playing) === "pause") mpv.current?.pause().catch(() => {})
                        else mpv.current?.play().catch(() => {})
                    }}
                    onRetry={canRetry ? tryAgain : undefined}
                    onClose={() => void close()}
                />
            ) : pip ? null : (
                <>
                    {loadingPicture({ started, failed: !!errorText, pip }) && (
                        <Animated.View pointerEvents="none" exiting={reduceMotion ? undefined : PICTURE_OUT} style={[StyleSheet.absoluteFill, SHAPED_ROW]}>
                            <View style={keepsShape ? [SHAPED, { overflow: "hidden" }] : StyleSheet.absoluteFill}>
                                <EpisodePicture info={pictureInfo} />
                            </View>
                        </Animated.View>
                    )}
                    <View collapsable={false} pointerEvents={settling ? "none" : "box-none"} style={[StyleSheet.absoluteFill, { opacity: settling ? 0 : 1 }]}>

                    {/* The video surface: taps, double taps, swipes; in the box a vertical drag scrolls the page. The long
                        press is the native gesture around it (hold) */}
                    <GestureDetector gesture={hold}>
                        <View
                            style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}
                            onLayout={e => (surface.current = { width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
                            onStartShouldSetResponder={() => true}
                            onResponderTerminationRequest={() => true}
                            onResponderGrant={onGrant}
                            onResponderMove={onMove}
                            onResponderRelease={e => onEnd(e, false)}
                            onResponderTerminate={e => onEnd(e, true)}
                        >
                            <PictureButton bars={bars} onToggle={() => (bars.get() ? hideBars() : showBars())} />
                        </View>
                    </GestureDetector>

                    {!!errorText && (
                        <View className={smallCard ? "absolute inset-0 items-center justify-center gap-3 bg-black/80 px-4" : "absolute inset-0 items-center justify-center gap-4 bg-black/80 px-8"}>
                            <Text accessibilityLiveRegion="polite" className="text-center text-[15px] text-white">{errorShown}</Text>
                            <View className="flex-row flex-wrap justify-center gap-2">
                                {canRetry && <ErrorButton main text={t("Try again", "Erneut versuchen")} onPress={tryAgain} />}
                                {offerTorrents && pickAnotherTorrent && (
                                    <ErrorButton text={t("Pick another torrent", "Anderen Torrent wählen")} onPress={() => pickAnotherTorrent(() => void close())} />
                                )}
                                {manyQualities && <ErrorButton text={t("Other quality", "Andere Qualität")} onPress={() => openMenu("quality", null)} />}
                                {/* the anime page has the source's list; the card already stands on it */}
                                {!!online && !online.pageGone && !box && (
                                    <ErrorButton text={t("Other source", "Andere Quelle")} onPress={() => movePlace({ kind: "size-button" })} />
                                )}
                                {smallCard ? (
                                    <Pressable accessibilityRole="button" accessibilityLabel={t("Close", "Schließen")} onPress={() => void close()} className="h-12 w-12 items-center justify-center rounded-full bg-white/15 active:bg-white/25">
                                        <X size={20} color="#fff" />
                                    </Pressable>
                                ) : <ErrorButton text={t("Close", "Schließen")} onPress={() => void close()} />}
                            </View>
                        </View>
                    )}

                    {!!ripple && (
                        <View pointerEvents="none" className="absolute top-0 bottom-0 justify-center" style={ripple.side === "left" ? { left: box ? "4%" : "12%" } : { right: box ? "4%" : "12%" }}>
                            <Animated.View key={ripple.key} entering={pop} exiting={unpop} className="rounded-full bg-black/55 px-4 py-2.5">
                                <Text className="text-[15px] font-semibold text-white">{ripple.text} s</Text>
                            </Animated.View>
                        </View>
                    )}

                    {!!hud && (
                        <View pointerEvents="none" className="absolute"
                            style={HUD_PLACE}>
                            <Animated.View entering={pop} exiting={unpop} className="rounded-full bg-black/65 px-4 py-2.5">
                                <Text className="text-[15px] font-semibold text-white">{hud.text}</Text>
                            </Animated.View>
                        </View>
                    )}

                    {!!message && (
                        <Animated.View entering={pop} exiting={unpop} pointerEvents="none" className="absolute self-center rounded-full bg-black/65 px-4 py-2" style={{ top: topBarHeight + (castPill ? 56 : box ? 4 : 8) }}>
                            <Text className="text-sm font-semibold text-white">{message}</Text>
                        </Animated.View>
                    )}

                    {/* Top bar */}
                    <BarsLayer bars={bars} fade={fadeStyle} onTouchStart={scheduleHide} style={{
                        position: "absolute", left: 0, right: 0, top: 0,
                        paddingTop: topPad(frameWidth, fillsScreen, edge.top), paddingLeft: edge.left + vc.padX, paddingRight: edge.right + vc.padX, paddingBottom: barFadeTop,
                        backgroundImage: "linear-gradient(to bottom, rgba(0,0,0,0.62), rgba(0,0,0,0.26) 62%, transparent)",
                    }}>
                        {/* Top left the X, which closes the player in every size (small again: the size button or Back), the title,
                            then the labelled buttons; an upright phone has them in a second row. Picture in picture, the TV and the
                            volume are in the menu. What needs the video has its place from the start, dimmed until then. */}
                        <BarSizeContext value={vc.button}><BarDiscContext value>
                        <View className="flex-row items-center" style={{ minHeight: vc.button, gap: PILL_GAP }}>
                            <BarButton label={t("Close player", "Player schließen")} onPress={() => void close()}><X size={barIcon} color="#fff" /></BarButton>
                            <View className="min-w-0 flex-1" pointerEvents="none">
                                {!smallCard && <>
                                    {!!animeTitle && <Text numberOfLines={1} className="text-white/70" style={{ fontSize: vc.titleText * 0.9 }}>{animeTitle}</Text>}
                                    {!!title && <Text numberOfLines={1} className="font-semibold text-white" style={{ fontSize: vc.titleText + 1 }}>{title}</Text>}
                                </>}
                            </View>
                            {!pillRow && pillButtons}
                            <PillButton icon={Settings} label={settingsText} text={headWords.settings ? settingsText : null} onPress={button => openMenu("main", button)} />
                        </View>
                        {pillRow && <View className="flex-row items-center" style={{ marginTop: PILL_GAP, paddingLeft: 4, gap: PILL_GAP }}>{pillButtons}</View>}
                        </BarDiscContext></BarSizeContext>
                    </BarsLayer>

                    {/* "Playing on …": stays while the bars hide, the phone is paused while the TV plays */}
                    {castPill && (
                        <Animated.View entering={pop} exiting={unpop} pointerEvents="box-none" className="absolute left-0 right-0 items-center"
                            style={{ top: topBarHeight + 8 }}>
                            <CastPill device={playerCast.state.device ?? ""} onPress={() => playerCast.setOpen(true)} />
                        </Animated.View>
                    )}

                    {/* Centre: previous episode, −5, play/pause, +10, next episode, exactly in the middle of the frame in every size
                        (no insets, no bars counted) */}
                    {!errorText && (
                        <View pointerEvents="box-none" style={{
                            position: "absolute", left: 0, top: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center",
                        }}>
                            {/* only the row is the fading layer: over the whole picture it cost a screen of texture */}
                            <BarSizeContext value={vc.episode}><BarDiscContext value>
                            <BarsLayer bars={bars} fade={fadeStyle} onTouchStart={scheduleHide} style={{ flexDirection: "row", alignItems: "center", gap: rowGap }}>
                                {episodeButtons && (
                                    <BarButton label={t("Previous episode", "Vorherige Folge")} disabled={!playlist.hasPreviousEpisode} onPress={() => switchEpisode("previous")}>
                                        <SkipBack size={vc.episodeIcon} color="#fff" />
                                    </BarButton>
                                )}
                                {/* until the file is open the spinner stands here; the row keeps its width */}
                                {hasVideo ? <>
                                    <CenterSeek seconds={-seekStep(seekBack, SEEK_BACK_SECONDS)} size={vc.seek} onSeek={s => { seekBy(s); showBars() }} />
                                    <Pressable
                                        accessibilityRole="button"
                                        accessibilityLabel={playing ? t("Pause", "Pause") : t("Play", "Abspielen")}
                                        onPress={() => { togglePlay(); showBars() }}
                                        className="items-center justify-center rounded-full border border-white/20 bg-black/40 active:bg-black/55"
                                        style={({ pressed }) => ({ width: vc.play, height: vc.play, transform: [{ scale: pressed ? 0.92 : 1 }] })}
                                    >
                                        {hasVideo && !spinning && <PlayPauseIcon playing={playing} size={vc.playIcon} />}
                                    </Pressable>
                                    <CenterSeek seconds={seekStep(seekForward, SEEK_FORWARD_SECONDS)} size={vc.seek} onSeek={s => { seekBy(s); showBars() }} />
                                </> : <View style={{ width: vc.seek * 2 + vc.play + rowGap * 2, height: vc.play }} />}
                                {episodeButtons && (
                                    <BarButton label={t("Next episode", "Nächste Folge")} disabled={!playlist.hasNextEpisode} onPress={() => switchEpisode("next")}>
                                        <SkipForward size={vc.episodeIcon} color="#fff" />
                                    </BarButton>
                                )}
                            </BarsLayer>
                            </BarDiscContext></BarSizeContext>
                            {spinning && (
                                <PlayerLoading loadingState={loadingState} torrent={torrentStream} midStream={hasVideo && started} below={vc.play / 2 + 8} />
                            )}
                        </View>
                    )}

                    {/* The auto next countdown: in line with the bar's right edge (its padding and the screen's inset), 12dp above its
                        row of buttons, so it never touches the size button */}
                    {countdown !== null && (
                        <Animated.View entering={pop} exiting={unpop} className="absolute flex-row items-center gap-2 rounded-full bg-black/70 py-1.5 pl-4 pr-1.5"
                            style={{ right: edge.right + vc.padX, bottom: barHeight + (box ? 4 : 12) }}>
                            <Text className="text-sm font-semibold text-white">{t(`Next episode in ${countdown}`, `Nächste Folge in ${countdown}`)}</Text>
                            {/* 36dp pills, 48dp to touch */}
                            <Pressable accessibilityRole="button" onPress={() => setCountdown(null)} hitSlop={6} className="rounded-full px-3 py-2 active:bg-white/15">
                                <Text className="text-sm text-white/80">{t("Cancel", "Abbrechen")}</Text>
                            </Pressable>
                            <Pressable accessibilityRole="button" onPress={() => { setCountdown(null); switchEpisode("next") }} hitSlop={6} className="rounded-full bg-white px-3 py-2 active:bg-white/80">
                                <Text className="text-sm font-semibold text-black">{t("Play now", "Jetzt abspielen")}</Text>
                            </Pressable>
                        </Animated.View>
                    )}

                    {/* Bottom bar: full fills the screen ([data-vc-inline="false"]), upright too: the 1.25rem room under it; the box
                        ([data-vc-inline="true"]) only its own padding */}
                    <BarsLayer bars={bars} fade={fadeStyle} onTouchStart={scheduleHide} style={{
                        position: "absolute", left: 0, right: 0, bottom: 0,
                        paddingTop: barFadeBottom, paddingBottom: bottomPad(frameWidth, !mini && !box, edge.bottom), paddingLeft: edge.left + vc.padX, paddingRight: edge.right + vc.padX,
                        backgroundImage: "linear-gradient(to top, rgba(0,0,0,0.72), rgba(0,0,0,0.3) 62%, transparent)",
                    }}>
                        <View className="flex-row items-center" style={{ height: barHeight - bottomPad(frameWidth, !mini && !box, edge.bottom) }}>
                        {/* no "0:00 / 0:00" before the length is known; its place stays */}
                        <Pressable accessibilityRole="button" onPress={flipRemaining} disabled={!duration} importantForAccessibility={duration ? "auto" : "no-hide-descendants"}
                            accessibilityHint={t("Switches between elapsed and remaining time", "Wechselt zwischen vergangener und verbleibender Zeit")}
                            hitSlop={{ top: 4 }} className="h-full justify-center pl-1" style={{ opacity: duration ? 1 : 0 }}>
                            {/* the episode's longest time holds the place, so the time bar never moves while the time runs */}
                            <View>
                                <Text className="font-semibold opacity-0" accessible={false} importantForAccessibility="no" style={{ fontSize: vc.timeText, fontVariant: ["tabular-nums"] }}>
                                    {`-${formatTime(duration || 600)} / ${formatTime(duration || 600)}`}
                                </Text>
                                {/* a shadow keeps the white time readable on a bright picture */}
                                <Text numberOfLines={1} className="absolute left-0 right-0 top-0 font-semibold text-white" style={{ fontSize: vc.timeText, fontVariant: ["tabular-nums"], ...TIME_SHADOW }}>
                                    <LiveTimeText timeStore={barsTime} duration={duration} remainingMode={remainingMode} />
                                    <Text className="font-medium text-white/80" style={{ fontSize: vc.timeText, ...TIME_SHADOW }}> / {formatTime(duration)}</Text>
                                </Text>
                            </View>
                        </Pressable>
                        <TimeBar
                            timeStore={barsTime}
                            duration={duration}
                            pieces={barPieces}
                            highlight={highlightSkips}
                            track={vc.track}
                            thumbSize={vc.thumb}
                            onTouchDown={() => {
                                playingAtBarTouch.current = playingRef.current
                                // a tap on the bar while it fades out brings it back and does not seek
                                barWoken.current = !bars.get()
                                if (barWoken.current) showBars()
                            }}
                            onScrubStart={() => {
                                barWoken.current = false
                                if (hideTimer.current) clearTimeout(hideTimer.current)
                                setBars(true)
                            }}
                            onScrubEnd={target => {
                                if (target !== null && !barWoken.current) seekTo(target)
                                barWoken.current = false
                                // the seek never leaves a playing video paused (box, S22 4.4.0: tap → 0:01 and paused)
                                if (playAfterBarSeek(playingAtBarTouch.current, target)) mpv.current?.play().catch(() => {})
                                scheduleHide()
                            }}
                        />
                        {/* r22: on every device (tablets too): fullscreen <-> the box on the anime page (else the mini player) */}
                        <BarSizeContext value={vc.button}>
                            <BarButton label={fullscreen ? t("Exit fullscreen", "Vollbild beenden") : t("Fullscreen", "Vollbild")} onPress={toggleFullscreen}>
                                {fullscreen ? <Minimize size={barIcon} color="#fff" /> : <Maximize size={barIcon} color="#fff" />}
                            </BarButton>
                        </BarSizeContext>
                        </View>
                    </BarsLayer>

                    {/* Over the time bar: skip at the left, "Auto skip" at the right */}
                    {autoShown && (
                        <BarsLayer bars={bars} fade={fadeStyle} onTouchStart={scheduleHide} style={{ position: "absolute", right: edge.right + vc.padX, bottom: skipBottom }}>
                            <Pressable accessibilityRole="switch" accessibilityState={{ checked: autoSkip }} accessibilityLabel={autoText}
                                onPress={() => { setAutoSkip(!autoSkip); showBars() }} hitSlop={barButtonHitSlop(skipHeight)}
                                className={cn("flex-row items-center gap-2 rounded-full border border-white/25 bg-black/70 active:bg-black/85", smallCard ? "px-3" : "px-4")} style={{ height: skipHeight }}>
                                <Text numberOfLines={1} className="font-semibold text-white" style={{ fontSize: smallCard ? 13 : 14 }}>{skipLabels.autoShort ? autoTextShort : autoText}</Text>
                                <View className={cn("h-4 justify-center rounded-full px-0.5", autoSkip ? "items-end bg-brand-500" : "items-start bg-white/30")} style={{ width: AUTO_SWITCH }}>
                                    <View className="h-3 w-3 rounded-full bg-white" />
                                </View>
                            </Pressable>
                        </BarsLayer>
                    )}
                    {!!skipPart && (
                        <SkipPill bars={bars} covered={menuOpen} alone={skipAlone} still={reduceMotion} place={{ left: edge.left + vc.padX, bottom: skipBottom }} height={skipHeight} small={smallCard}
                            label={skipText(skipPart.label)} text={skipLabels.skipShort ? skipShort : skipText(skipPart.label)}
                            onTouchStart={() => { if (bars.get()) scheduleHide() }} onSkip={() => seekTo(skipPart.end)} />
                    )}
                    </View>
                </>
            )}
            {/* mpv drops its picture before the view goes: the episode's picture covers that. Fullscreen turns black with the screen */}
            {closing && (
                <View pointerEvents="none" style={[mini ? videoStyle : StyleSheet.absoluteFill, { backgroundColor: "#000", overflow: "hidden" }]}>
                    {!fullscreen && <EpisodePicture info={pictureInfo} />}
                </View>
            )}
            {!!box && !pip && <BoxCorners />}
        </Animated.View>
        </View>
        {/* A phone turned with the box shown: nothing wide while upright, over the whole turned window by layout alone, before
            React hears of the turn and shows the fullscreen */}
        {!!box && !pip && !isTablet && !landscape && (
            <View collapsable={false} pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: window.width, right: 0, zIndex: 70, elevation: 70, shadowColor: "transparent" }}>
                <View collapsable={false} style={TURN_COVER} />
            </View>
        )}

        {/* Menus over the whole window, also from the box (r22); above the bar and rail while open */}
        <View ref={rootRef} collapsable={false} pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 60, elevation: menuOpen ? 60 : 0 }]}>
            <CastSheet cast={playerCast} title={castTitle(animeTitle, title)} hasNext={playlist.hasNextEpisode} onNext={() => switchEpisode("next")} />

            <PlayerMenu
                open={menuOpen}
                onOpenChange={setMenuOpen}
                page={menuPage}
                onPageChange={setMenuPage}
                anchor={menuAnchor}
                subtitleKind={playingSubKind}
                tracks={tracks}
                audioId={audioId}
                subId={subId}
                assStyles={playingSubStyles}
                onAudio={track => selectAudio(track)}
                onSubtitle={pickSubtitle}
                onWishLanguage={(type, lang) => {
                    if (mediaId) setTrackMemory(memory => rememberLanguage(memory, mediaId, type, lang))
                    if (type === "sub") onlineEvents?.current?.subtitle({ language: lang })
                }}
                onTranslateSettings={translation.onSettingsChange}
                speed={speed}
                onSpeed={setSpeed}
                volume={{
                    value: muted ? 0 : volume,
                    set: value => {
                        setVolume(value)
                        if (muted) setMuted(false)
                    },
                }}
                onPictureInPicture={canEnterPip(casting, hasVideo) ? () => {
                    setMenuOpen(false)
                    void mpv.current?.enterPictureInPicture()
                } : undefined}
                onCast={playerCast.available ? () => {
                    setMenuOpen(false)
                    playerCast.setOpen(true)
                } : undefined}
                inPicture={inPicture}
                qualities={online?.qualities}
                quality={online?.quality}
                qualityTexts={online?.qualityTexts}
                onQuality={value => onlineEvents?.current?.quality(value)}
                onSave={online?.download ? saveEpisode : undefined}
                saving={saving}
                onKeep={keepStream.onKeep}
                keepState={keepStream.keepState}
                onExternal={packageName => {
                    if (!info?.streamUrl) return
                    mpv.current?.pause().catch(() => {})
                    setMenuOpen(false)
                    // only main episodes move the progress; back in the app it asks "Mark episode N as watched?"
                    const main = !info.episode?.type || info.episode.type === "main"
                    void openWithWatchedAsk(mediaId && progressNumber && main ? { mediaId, episodeNumber: progressNumber } : null,
                        () => openInPlayerApp(info.streamUrl, packageName))
                }}
            />
        </View>
    </>)
}

function KeepScreenOn() {
    useKeepAwake("seanime-player")
    return null
}

/**
 * One fading part of the controls. It alone hears whether the bars are shown; hidden (opacity 0) it takes no touches and
 * leaves the accessibility tree, the picture's button brings it back.
 */
function BarsLayer({ bars, fade, style, onTouchStart, children }: {
    bars: BarsStore
    fade: React.ComponentProps<typeof Animated.View>["style"]
    style: ViewStyle
    onTouchStart: () => void
    children: React.ReactNode
}) {
    const shown = useBarsShown(bars)
    return (
        <Animated.View pointerEvents={shown ? "box-none" : "none"} importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
            accessibilityElementsHidden={!shown} onTouchStart={onTouchStart} renderToHardwareTextureAndroid style={[style, fade]}>
            {children}
        </Animated.View>
    )
}

/** The picture as TalkBack's button; as large as the surface around it, which answers the touches */
function PictureButton({ bars, onToggle }: { bars: BarsStore, onToggle: () => void }) {
    const t = useTr()
    const shown = useBarsShown(bars)
    return (
        <View
            style={StyleSheet.absoluteFill}
            accessible
            accessibilityRole="button"
            accessibilityLabel={shown ? t("Hide controls", "Steuerelemente ausblenden") : t("Show controls", "Steuerelemente einblenden")}
            accessibilityActions={[{ name: "activate" }]}
            onAccessibilityAction={onToggle}
        />
    )
}

/** `--vc-btn` of the bar around the buttons (44dp, a tablet 48dp); the mini player keeps 44dp */
const BarSizeContext = React.createContext(44)
/** PL5 6: the top row's icons get the centre's quiet dark disc (0fbe912c), so they read on a bright scene; no blur */
const BarDiscContext = React.createContext(false)

function BarButton({ label, disabled = false, onPress, children }: { label: string, disabled?: boolean, onPress: (button: ViewRef | null) => void, children: React.ReactNode }) {
    const ref = React.useRef<ViewRef>(null)
    const size = React.use(BarSizeContext)
    const disc = React.use(BarDiscContext)
    return (
        <Pressable
            ref={ref}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => onPress(ref.current)}
            hitSlop={barButtonHitSlop(size)}
            className={disc ? "items-center justify-center rounded-full bg-black/30 active:bg-black/45" : "items-center justify-center rounded-full active:bg-white/15"}
            style={({ pressed }) => ({ width: size, height: size, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.92 : 1 }] })}
        >
            {children}
        </Pressable>
    )
}

/** A labelled button of the top bar; without room its `text` goes (headerPills), the icon and TalkBack's name stay */
function PillButton({ icon: Icon, label, text, disabled = false, onPress }: {
    icon: typeof Captions, label: string, text: string | null, disabled?: boolean, onPress: (button: ViewRef | null) => void
}) {
    const ref = React.useRef<ViewRef>(null)
    return (
        <Pressable
            ref={ref}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => onPress(ref.current)}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            className="flex-row items-center justify-center rounded-full border border-white/25 bg-black/30 active:bg-black/45"
            style={({ pressed }) => ({ height: PILL_HEIGHT, paddingHorizontal: PILL_PAD, gap: 6, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] })}
        >
            <Icon size={PILL_ICON} color="#fff" />
            {!!text && <Text numberOfLines={1} className="font-semibold text-white" style={{ fontSize: PILL_FONT, fontVariant: ["tabular-nums"] }}>{text}</Text>}
        </Pressable>
    )
}

/** Whether the skip button of this part still stands by itself (SKIP_ALONE_MS of playing); leaving the part starts it anew. */
function useSkipAlone(part: SkipSegment | null | undefined, playing: boolean) {
    const start = part?.start ?? null
    const seen = React.useRef<{ start: number, spent: number } | null>(null)
    const [over, setOver] = React.useState<number | null>(null)
    if (start === null && over !== null) setOver(null)
    React.useEffect(() => {
        if (start === null) {
            seen.current = null
            return
        }
        if (!playing) return
        const left = skipAloneLeft(seen.current, start)
        const since = Date.now()
        const timer = setTimeout(() => setOver(start), left)
        return () => {
            clearTimeout(timer)
            seen.current = { start, spent: SKIP_ALONE_MS - left + Date.now() - since }
        }
    }, [start, playing])
    return start !== null && over !== start
}

/** The little switch in "Auto skip", dp wide */
const AUTO_SWITCH = 28

/** "Skip Opening": its own small layer, shown while it stands `alone` or with the bars */
function SkipPill({ bars, covered, alone, still, place, height, small, label, text, onSkip, onTouchStart }: {
    /** a window of the player stands open */
    covered: boolean
    bars: BarsStore, alone: boolean, still: boolean, place: { left: number, bottom: number }, height: number, small: boolean, label: string, text: string, onSkip: () => void, onTouchStart: () => void
}) {
    const barsShown = useBarsShown(bars)
    const shown = !covered && (alone || barsShown)
    const fade = useAnimatedStyle(() => ({
        opacity: withTiming(shown ? 1 : 0, { duration: still ? 0 : shown ? BAR_IN_MS : BAR_OUT_MS, easing: BAR_EASE }),
    }), [shown, still])
    return (
        <Animated.View entering={still ? undefined : POP_IN} exiting={still ? undefined : POP_OUT} pointerEvents="box-none" style={{ position: "absolute", ...place }}>
            <Animated.View pointerEvents={shown ? "box-none" : "none"} importantForAccessibility={shown ? "auto" : "no-hide-descendants"} onTouchStart={onTouchStart} style={fade}>
                <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onSkip} hitSlop={barButtonHitSlop(height)}
                    className={cn("justify-center rounded-full border border-white/25 bg-black/70 active:bg-black/85", small ? "px-3" : "px-4")} style={{ height }}>
                    <Text numberOfLines={1} className="font-semibold text-white" style={{ fontSize: small ? 13 : 14 }}>{text}</Text>
                </Pressable>
            </Animated.View>
        </Animated.View>
    )
}

/** The episode's picture, darkened, while its video loads; a hidden spoiler picture gives way to the anime's */
function EpisodePicture({ info }: { info: NativePlayer_PlaybackInfo | null | undefined }) {
    const ts = useThemeSettings()
    const spoiler = useEpisodeSpoilerState(ts, {
        mediaId: info?.media?.id, episodeNumber: info?.episode?.progressNumber, watchedProgress: info?.entryListData?.progress,
    })
    const picture = (spoiler.isSpoiler && ts.hideAnimeSpoilerThumbnails ? "" : info?.episode?.episodeMetadata?.image) || (info?.media ? backdropImageOf(info.media) : "")
    if (!picture) return null
    return <>
        <Image source={getImageUrl(picture)} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
        <View style={StyleSheet.absoluteFill} className="bg-black/50" />
    </>
}

const BOX_CORNERS: ViewStyle[] = [
    { left: 0, top: 0 },
    { right: 0, top: 0, transform: [{ rotate: "90deg" }] },
    { right: 0, bottom: 0, transform: [{ rotate: "180deg" }] },
    { left: 0, bottom: 0, transform: [{ rotate: "270deg" }] },
]

/** The card's round corners (`rounded-surface`, 16dp): the video's own surface ignores a clip, so the page's ground covers them */
function BoxCorners() {
    const ground = useThemeColors().background
    return BOX_CORNERS.map((place, index) => (
        <View key={index} pointerEvents="none" style={[{ position: "absolute", width: 16, height: 16 }, place]}>
            <Svg width={16} height={16}><Path d="M0 0H16A16 16 0 0 0 0 16Z" fill={ground} /></Svg>
        </View>
    ))
}

// Material "replay" / "forward" arrows with the seconds inside (media-core-control-bar.tsx)
const SEEK_BACK_PATH = "M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"
const SEEK_FORWARD_PATH = "M18 13c0 3.31-2.69 6-6 6s-6-2.69-6-6 2.69-6 6-6v4l5-5-5-5v4c-4.42 0-8 3.58-8 8s3.58 8 8 8 8-3.58 8-8h-2z"

function CenterSeek({ seconds, size, onSeek }: { seconds: number, size: number, onSeek: (seconds: number) => void }) {
    const t = useTr()
    const back = seconds < 0
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={back ? t(`Back ${-seconds} seconds`, `${-seconds} Sekunden zurück`) : t(`Forward ${seconds} seconds`, `${seconds} Sekunden vor`)}
            onPress={() => onSeek(seconds)}
            hitSlop={barButtonHitSlop(size)}
            // PL2: a quiet dark disc keeps the white arrow readable on a bright scene (the play button has its own)
            className="items-center justify-center rounded-full bg-black/30 active:bg-black/45"
            style={({ pressed }) => ({ width: size, height: size, transform: [{ scale: pressed ? 0.92 : 1 }] })}
        >
            <Svg width={size * 0.64} height={size * 0.64} viewBox="0 0 24 24">
                <Path d={back ? SEEK_BACK_PATH : SEEK_FORWARD_PATH} fill="#fff" />
                <SvgText x="12" y="15.4" fontSize="6.5" fontWeight="700" fill="#fff" textAnchor="middle">{Math.abs(seconds)}</SvgText>
            </Svg>
        </Pressable>
    )
}

function PlayPauseIcon({ playing, size, color = "#fff" }: { playing: boolean, size: number, color?: string }) {
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
            {playing
                ? <><Path d="M7.25 5h1.75a1.25 1.25 0 0 1 1.25 1.25v11.5A1.25 1.25 0 0 1 9 19H7.25A1.25 1.25 0 0 1 6 17.75V6.25A1.25 1.25 0 0 1 7.25 5z" fill={color} /><Path d="M15 5h1.75A1.25 1.25 0 0 1 18 6.25v11.5A1.25 1.25 0 0 1 16.75 19H15a1.25 1.25 0 0 1-1.25-1.25V6.25A1.25 1.25 0 0 1 15 5z" fill={color} /></>
                : <Path d="M8.5 5.65v12.7a1 1 0 0 0 1.53.85l10.16-6.35a1 1 0 0 0 0-1.7L10.03 4.8a1 1 0 0 0-1.53.85z" fill={color} />}
        </Svg>
    )
}

/**
 * The time bar (video-core-time-range.tsx): scrubs only after 10 px sideways; a cancelled touch never moves the video.
 * `.vc-time-range`: 44dp to touch, `--vc-track` high, the thumb `--vc-thumb` (1.35× while scrubbing), half a thumb + 4dp
 * in from the bar's sides.
 */
/** The time beside the bar, drawn again only when its text changes */
function LiveTimeText({ timeStore, duration, remainingMode }: { timeStore: PlayerTimeStore, duration: number, remainingMode: boolean }) {
    return usePlayerTime(timeStore, time => remainingMode ? `-${formatTime(duration - time.position)}` : formatTime(time.position))
}

function LiveMiniPlayer({ timeStore, duration, ...props }: Omit<React.ComponentProps<typeof MiniPlayer>, "progress"> & { timeStore: PlayerTimeStore, duration: number }) {
    const progress = usePlayerTime(timeStore, time => progressFraction(time.position, duration))
    return <MiniPlayer progress={progress} {...props} />
}

/**
 * PL2 performance: the bar's progress, buffer, thumb and scrub label move on the UI thread (shared values), so neither the
 * player's 500 ms ticks nor a drag draw it again in React; only the scrub label's text changes, once per second shown.
 */
function TimeBar({ timeStore, duration, pieces, highlight, track, thumbSize, onTouchDown, onScrubStart, onScrubEnd }: {
    timeStore: PlayerTimeStore
    duration: number
    pieces: TimeBarPiece[]
    highlight: boolean
    track: number
    thumbSize: number
    onTouchDown: () => void
    onScrubStart: () => void
    onScrubEnd: (target: number | null) => void
}) {
    const colors = useThemeColors()
    const t = useTr()
    // Touch moves arrive faster than React re-renders: the handlers read the latest state from the ref (with only the
    // state, the first moves saw "idle" and a drag never scrubbed – S22)
    const scrubRef = React.useRef<ScrubState>(SCRUB_IDLE)
    const width = React.useRef(0)
    const barWidth = useSharedValue(0)
    const position = useSharedValue(timeStore.get().position)
    const buffered = useSharedValue(timeStore.get().buffered)
    const scrubbing = useSharedValue(0)
    const scrubRatio = useSharedValue(0)
    const [label, setLabel] = React.useState<string | null>(null)
    const labelRef = React.useRef<string | null>(null)
    const showLabel = (text: string | null) => {
        if (text === labelRef.current) return
        labelRef.current = text
        setLabel(text)
    }
    React.useEffect(() => {
        const read = () => {
            const time = timeStore.get()
            position.set(time.position)
            buffered.set(time.buffered)
        }
        read()
        return timeStore.subscribe(read)
    }, [timeStore, position, buffered])
    // TalkBack: the value in 10 s steps (a value per tick would announce all the time)
    const spoken = usePlayerTime(timeStore, time => Math.floor(time.position / 10) * 10)
    const setScrub = (next: ScrubState) => {
        scrubRef.current = next
        if (next.phase === "scrubbing") {
            scrubRatio.set(next.ratio)
            scrubbing.set(1)
            showLabel(formatTime(next.ratio * duration))
        } else {
            scrubbing.set(0)
            showLabel(null)
        }
    }
    const step = (seconds: number) => {
        if (duration <= 0) return
        onTouchDown()
        onScrubEnd(Math.min(duration, Math.max(0, timeStore.get().position + seconds)))
    }
    const thumbStyle = useAnimatedStyle(() => {
        const on = scrubbing.get() === 1
        const ratio = on ? scrubRatio.get() : duration > 0 ? Math.min(1, Math.max(0, position.get() / duration)) : 0
        return { transform: [{ translateX: ratio * barWidth.get() - thumbSize / 2 }, { scale: on ? 1.35 : 1 }] }
    }, [duration, thumbSize])
    const labelStyle = useAnimatedStyle(() => ({
        transform: [{ translateX: scrubRatio.get() * barWidth.get() - 28 }],
    }))

    return (
        <View
            className="h-11 flex-1 justify-center"
            // 44dp high, 48dp to touch
            hitSlop={{ top: 4 }}
            style={{ marginHorizontal: 14 }}
            onLayout={e => {
                width.current = e.nativeEvent.layout.width
                barWidth.set(e.nativeEvent.layout.width)
            }}
            onStartShouldSetResponder={() => duration > 0}
            onResponderTerminationRequest={() => scrubRef.current.phase !== "scrubbing"}
            onResponderGrant={e => {
                onTouchDown()
                setScrub(scrubDown(e.nativeEvent.locationX, e.nativeEvent.locationY))
            }}
            onResponderMove={e => {
                const current = scrubRef.current
                const next = scrubMove(current, e.nativeEvent.locationX, e.nativeEvent.locationY, width.current)
                if (next.phase === "scrubbing" && current.phase !== "scrubbing") onScrubStart()
                setScrub(next)
            }}
            onResponderRelease={e => {
                const target = scrubUp(scrubRef.current, e.nativeEvent.locationX, width.current, duration)
                setScrub(SCRUB_IDLE)
                onScrubEnd(target)
            }}
            onResponderTerminate={() => {
                setScrub(SCRUB_IDLE)
                onScrubEnd(null)
            }}
            accessibilityRole="adjustable"
            accessibilityLabel={t("Playback position", "Wiedergabeposition")}
            accessibilityValue={{ min: 0, max: Math.round(duration), now: spoken, text: `${formatTime(spoken)} / ${formatTime(duration)}` }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={e => step(e.nativeEvent.actionName === "increment" ? 10 : -10)}
        >
            {/* one rounded piece per chapter, 3 px apart (MediaCoreTimeRangeSegment): track, buffer, progress */}
            <View pointerEvents="none" className="flex-row" style={{ height: track }}>
                {pieces.map((piece, i) => (
                    <TimeBarPieceView key={piece.start} piece={piece} first={i === 0} duration={duration} highlight={highlight}
                        position={position} buffered={buffered} scrubbing={scrubbing} scrubRatio={scrubRatio} accent={colors.smAccent} />
                ))}
            </View>
            <Animated.View pointerEvents="none" className="absolute left-0 rounded-full"
                style={[{ width: thumbSize, height: thumbSize, backgroundColor: colors.smAccent }, thumbStyle]} />
            {label !== null && (
                <Animated.View pointerEvents="none" className="absolute left-0 rounded-md bg-black/70 px-2 py-1" style={[{ bottom: 40 }, labelStyle]}>
                    <Text className="text-sm text-white">{label}</Text>
                </Animated.View>
            )}
        </View>
    )
}

/** A chapter's piece of the time bar: its buffer and progress fills scale on the UI thread (no width, no layout) */
function TimeBarPieceView({ piece, first, duration, highlight, position, buffered, scrubbing, scrubRatio, accent }: {
    piece: TimeBarPiece, first: boolean, duration: number, highlight: boolean, accent: string
    position: SharedValue<number>, buffered: SharedValue<number>, scrubbing: SharedValue<number>, scrubRatio: SharedValue<number>
}) {
    const span = Math.max(piece.end - piece.start, 0.001)
    const total = Math.max(duration, 0.001)
    const bufferStyle = useAnimatedStyle(() => {
        const ratio = duration > 0 ? Math.min(1, buffered.get() / duration) : 0
        return { transform: [{ scaleX: Math.min(1, Math.max(0, (ratio * total - piece.start) / span)) }] }
    }, [duration, piece.start, span, total])
    const progressStyle = useAnimatedStyle(() => {
        const ratio = scrubbing.get() === 1 ? scrubRatio.get() : duration > 0 ? position.get() / duration : 0
        return { transform: [{ scaleX: Math.min(1, Math.max(0, (ratio * total - piece.start) / span)) }] }
    }, [duration, piece.start, span, total])
    return (
        <View className="h-full overflow-hidden rounded-lg"
            style={{ flexGrow: duration > 0 ? span : 1, flexBasis: 0, marginLeft: first ? 0 : 3,
                backgroundColor: highlight && piece.skip ? "rgba(253, 230, 138, 0.55)" : "rgba(255, 255, 255, 0.25)" }}>
            <Animated.View className="absolute inset-0 bg-white/25" style={[FILL_FROM_LEFT, bufferStyle]} />
            <Animated.View className="absolute inset-0" style={[FILL_FROM_LEFT, { backgroundColor: accent }, progressStyle]} />
        </View>
    )
}

const FILL_FROM_LEFT = { transformOrigin: "left center" } as const

/** A way out of an error over the picture; `main` is the first one to try */
function ErrorButton({ text, main, onPress }: { text: string, main?: boolean, onPress: () => void }) {
    return (
        <Pressable accessibilityRole="button" onPress={onPress} className={main ? "min-h-12 justify-center rounded-full bg-white px-5 active:bg-white/80" : "min-h-12 justify-center rounded-full bg-white/15 px-5 active:bg-white/25"}>
            <Text className={main ? "font-semibold text-black" : "font-semibold text-white"}>{text}</Text>
        </Pressable>
    )
}

/**
 * The mini player around the picture (r21): the picture and titles open the player, play/pause and × sit beside them as
 * their own 44dp buttons (before, they were nested in the "open" press area over the video, and a tap that slipped off
 * them opened the player), a progress line runs along the bottom edge. Phone: one row docked above the navigation bar;
 * tablet: the row under the picture. Only the buttons and the picture take touches; the page beside the card stays usable.
 */
function MiniPlayer({ frame, title, subtitle, playing, loading, picture, error, progress, onExpand, onPlay, onRetry, onClose }: {
    frame: MiniFrame, title: string, subtitle: string, playing: boolean, loading: boolean, picture: React.ReactNode, error: string | null, progress: number,
    onExpand: () => void, onPlay: () => void, onRetry?: () => void, onClose: () => void
}) {
    const colors = useThemeColors()
    const t = useTr()
    const bar = frame.kind === "bar"
    const pad = bar ? MINI_BAR.pad : MINI_CARD.pad
    // the row of titles and buttons: right of the picture on a phone, under it on a tablet
    const row = bar
        ? { left: pad + frame.video.width + 10, top: 0, right: 4, height: frame.height }
        : { left: 12, top: pad + frame.video.height, right: 4, height: MINI_CARD.rowHeight }
    return (
        <>
            {!!picture && (
                <View pointerEvents="none" className="absolute overflow-hidden" style={{ left: pad, top: pad, width: frame.video.width, height: frame.video.height }}>
                    {picture}
                </View>
            )}
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("Open player", "Player öffnen")}
                onPress={onExpand}
                className="absolute inset-0 active:bg-white/5"
            />
            {loading && (
                <View pointerEvents="none" className="absolute items-center justify-center" style={{ left: pad, top: pad, width: frame.video.width, height: frame.video.height }}>
                    <ActivityIndicator color="#fff" size="small" />
                </View>
            )}
            <View pointerEvents="box-none" className="absolute flex-row items-center" style={row}>
                <View pointerEvents="none" className="min-w-0 flex-1 justify-center pr-1">
                    {!!title && <Text numberOfLines={1} className="text-[14px] font-semibold" style={{ color: colors.smText }}>{title}</Text>}
                    {!!(error || subtitle) && (
                        <Text numberOfLines={error ? 2 : 1} className={cn("text-[12px]", error && "leading-[15px]")} style={{ color: error ? colors.smDanger : colors.smTextMuted }}>{error || subtitle}</Text>
                    )}
                </View>
                <BarSizeContext value={44}>
                    {!error && (
                        <BarButton label={playing ? t("Pause", "Pause") : t("Play", "Abspielen")} onPress={onPlay}>
                            <PlayPauseIcon playing={playing} size={24} color={colors.smText} />
                        </BarButton>
                    )}
                    {!!error && !!onRetry && (
                        <BarButton label={t("Try again", "Erneut versuchen")} onPress={onRetry}><RefreshCw size={20} color={colors.smText} /></BarButton>
                    )}
                    <BarButton label={t("Close player", "Player schließen")} onPress={onClose}><X size={22} color={colors.smText} /></BarButton>
                </BarSizeContext>
            </View>
            <View pointerEvents="none" className="absolute bottom-0 left-0 right-0" style={{ height: 2, backgroundColor: colors.smLine }}>
                <View style={{ height: 2, width: `${progress * 100}%`, backgroundColor: colors.smAccent }} />
            </View>
        </>
    )
}

/** Whether a screen reader (TalkBack) is on, kept up to date */
function useScreenReader() {
    const [on, setOn] = React.useState(false)
    React.useEffect(() => {
        let live = true
        AccessibilityInfo.isScreenReaderEnabled().then(enabled => live && setOn(enabled)).catch(() => {})
        const sub = AccessibilityInfo.addEventListener("screenReaderChanged", setOn)
        return () => {
            live = false
            sub.remove()
        }
    }, [])
    return on
}

/** How long close() waits for mpv to drop its surface before the player unmounts anyway. */
const EXIT_WAIT_MS = 1000

function wait(ms: number) {
    return new Promise<void>(resolve => setTimeout(resolve, ms))
}

type RouteSnapshot = { pathname: string, id: string | undefined }

/** Follows the route for the player without re-rendering it: only this empty component renders on a navigation. */
function RouteProbe({ intoRef }: { intoRef: React.RefObject<RouteSnapshot> }) {
    const pathname = usePathname()
    const { id } = useGlobalSearchParams<{ id?: string }>()
    React.useEffect(() => {
        intoRef.current = { pathname, id }
    }, [intoRef, pathname, id])
    return null
}
