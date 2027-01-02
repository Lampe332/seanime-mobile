import { GlassFill } from "@/components/ui/glass/glass-surface"
import type { PlaybackInfo } from "@/api/types"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/language/app-language"
import { setAppLockPictureInPicture } from "@/lib/app-lock/app-lock"
import { openInPlayerApp } from "@/lib/external-player-link/open-external-player"
import { openWithWatchedAsk } from "@/lib/external-player-link/watched-after-player"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import {
    assSubtitlePos,
    BAR_GAP,
    barsHeight,
    barsSubtitleMargin,
    BOX_BAR_FADE,
    BOX_SKIP_HEIGHT,
    bottomPad,
    boxControlSizes,
    controlSizes,
    NARROW_SUB_LINES,
    narrowSubtitle,
    narrowSubtitleScale,
    sideSubtitleMargin,
    SKIP_HEIGHT,
    skipShortened,
    SUB_MARGIN_X,
    textRoom,
    topPad,
} from "./logic/control-sizes"
import { useIsTabletScreen } from "@/lib/device/use-tablet-ui"
import { mediaCorePreferencesAtom } from "@/features/player/logic/media-core-preferences"
import { useSkipData } from "@/features/player/logic/aniskip"
import { useIntroDbSkip, playerIntroDbSkipAtom } from "@/features/player/logic/introdb"
import {
    playerAutoNextAtom,
    playerAutoPlayVideoAtom,
    autoSkipOpeningsAtom,
    playerStoredMutedAtom,
    playerStoredPlaybackRateAtom,
    playerStoredVolumeAtom,
    playerStoredVolumeBoostAtom,
    playerVideoFitAtom,
} from "@/features/player/logic/video-core.atoms"
import type { ExpoMpvViewRef } from "expo-mpv"
import { type PictureSize, ambientLightOf } from "./logic/player-ambient"
import { GestureDetector } from "react-native-gesture-handler"
import { useRouter } from "expo-router"
import { useAtom, useAtomValue, useSetAtom } from "jotai"
import Maximize from "lucide-react-native/icons/maximize"
import Minimize from "lucide-react-native/icons/minimize"
import Settings from "lucide-react-native/icons/settings"
import SkipBack from "lucide-react-native/icons/skip-back"
import SkipForward from "lucide-react-native/icons/skip-forward"
import X from "lucide-react-native/icons/x"
import React from "react"
import { barsTimeStore, createBarsStore, createPlayerTimeStore } from "./logic/player-time"
import { AppState, StyleSheet, View } from "react-native"
import Animated, { FadeOut, useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import type { MenuAnchor, PlayerMenuPage } from "./menu/menu-props"
import { PlayerMenu } from "./player-menu"
import { mpvVolume } from "./player-volume"
import { PlayerLoading, usePickAnotherTorrent } from "./torrent-stream-overlay"
import { miniPlayerTitle, suggestsOtherTorrent } from "./logic/torrent-stream-state"
import { useIsOnline } from "./logic/player-connection"
import { endedEarlyText, playerErrorText, playingKind } from "./logic/player-error"
import type { StreamStart } from "./logic/player-restart"
import {
    AUTO_NEXT_SECONDS,
    canEnterPip,
    clampTime,
    heldRate,
    seekBase,
    seekSettling,
    endAction,
    endedEarly, seekOver, strayedToEnd,
    playedPosition,
    stillEnded,
    type PendingSeek,
    isPlayingState,
    mkvNumberToMpvId,
    mpvIdToMkvNumber,
    ofOpenEpisode,
    rememberLanguage,
    playAfterBarSeek,
    remoteEpisode,
    sessionQueue,
    shouldSendCompleted,
    playerEpisodeTitle,
    playsFromStart,
    holdHostWhilePlaying,
    holdsHostNow,
} from "./logic/player-logic"
import {
    playerAmbientLightAtom,
    playerCastingAtom,
    playerFullscreenAtom,
    playerLeavingAtom,
    playerMiniAtom,
    playerSeekBackAtom,
    playerSeekForwardAtom,
} from "./logic/player.atoms"
import { playRequestAtom } from "@/features/entry/logic/play-request"
import { PlayerAmbientLight } from "./player-ambient-light"
import { SHEET_PICTURE_TOP, sheetPictureAlign } from "./logic/player-window-layout"
import { SubtitlesAudioIcon } from "./subtitles-audio-icon"
import { useRealWindow } from "./logic/page-window"
import { castTitle, playerCastUrl } from "./logic/player-cast"
import { CastPill, CastSheet, usePlayerCast } from "./player-cast-panel"
import { endPlayerOrientation } from "./logic/player-system"
import { askPlayOnLoad, dropPlayOnLoad, miniPlayCommand, playEpisodeKey, startOfLoad, loadingPicture, retryWay } from "./logic/player-chrome"
import { usePlayerPlaylist } from "./logic/use-player-playlist"
import { offlineWatched } from "@/features/android-downloads/logic/offline-playback"
import { askForDownloadNotices } from "@/features/android-downloads/logic/download-notifications"
import { useOfflineDownload } from "@/api/hooks/mobile-offline.hooks"
import { successFeedback } from "@/lib/device/feedback"
import type { OnlinePlayback } from "@/features/onlinestream/logic/onlinestream-player.atoms"
import { keepStreamPlace } from "@/features/onlinestream/logic/onlinestream-pageless"
import { holdHost, isHostProvider, releaseHost } from "@/aniyomi"
import { usePlayerLoadEvents } from "./logic/player-load-events"
import { useKeepStream } from "./logic/use-keep-stream"
import { usePlayerContinuity } from "./logic/player-continuity"
import { type PlayerCommands, usePlayerServer } from "./logic/use-player-server"
import { usePlaylistManager } from "@/features/playlists/global-playlist-manager"
import { playlistNavigation } from "@/features/playlists/logic/mobile-playlist-state"
import {
    BAR_EASE,
    BAR_IN_MS,
    BAR_OUT_MS,
    POP_IN,
    POP_OUT,
    useSkipAlone,
    PictureButton,
    ErrorCard,
    ErrorButton,
    BarsLayer,
    BarSizeContext,
    BarDiscContext,
    BarButton,
    CenterButtons,
    CountdownPill,
    SkipPill,
} from "./player-bar-parts"
import { useScreenReader } from "./logic/use-screen-reader"
import { type RouteSnapshot, RouteProbe } from "./route-probe"
import { wait, EXIT_WAIT_MS } from "./logic/player-timing"
import { KeepScreenOn, AnimatedMpvView, EpisodePicture, BoxCorners } from "./player-picture"
import { LiveMiniPlayer } from "./mini-player"
import { TimeTextButton, TimeBar } from "./player-time-bar"
import type { PlayerOffline } from "./logic/player-offline"
import { usePlayerPlace, usePlaceMoves, useBoxInView } from "./logic/use-player-place"
import { useOpenOptions } from "./logic/use-open-options"
import { useStreamAddress } from "./logic/use-stream-address"
import { useBarsTimer } from "./logic/use-bars-timer"
import { useFlash } from "./logic/use-flash"
import { usePlayerTracks } from "./logic/use-player-tracks"
import { useSubtitleLook } from "./logic/use-subtitle-look"
import { useSkipSegments } from "./logic/use-skip-segments"
import { useCountdown, useSleepTimer } from "./logic/use-player-countdowns"
import { usePlayerGestures } from "./logic/use-player-gestures"
import { usePictureWait } from "./logic/use-picture-wait"
import { useStartTimes } from "./logic/player-start-times"
import { usePlayerBack } from "./logic/use-player-back"
import { usePlayerFrames, SHAPED_ROW, SHAPED } from "./logic/use-player-frames"
import { PlayerNotes } from "./player-notes"

/*
 * The app's player on mpv (expo-mpv): centre buttons −5 / play / +10, bars that hide after 5 s, a time bar that scrubs only
 * after 10 px sideways, double tap to seek, long press = 2x. Swipes do nothing.
 * One player, three places (player-chrome playerView): fullscreen over everything, the box on its anime page, the mini
 * player anywhere else. It always plays on when the place changes: the mpv view is never remounted, only its frame moves.
 */

export type ViewRef = React.ComponentRef<typeof View>

const TURN_COVER = { position: "absolute", top: 0, bottom: 0, left: "-200%", width: "400%", backgroundColor: "#000" } as const

/** The loading picture gives way to the video's first one */
const PICTURE_OUT = FadeOut.duration(180).easing(BAR_EASE)

// The offline position is stored this often while playing, and on pause, close and end
const OFFLINE_SAVE_EVERY_S = 15
/** A connection that is back needs a moment until addresses resolve */
const BACK_ONLINE_MS = 1500

export function PlayerScreen({ info, loadingState, playbackError, onClose, offline, online, startingMediaId, failedStart, onRestart, onClearError }: {
    info: PlaybackInfo | null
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
    const t = useTr()
    const insets = useSafeAreaInsets()
    const window = useRealWindow()
    const isTablet = useIsTabletScreen()
    const reduceMotion = useMotionMode() === "reduced"
    const mpv = React.useRef<ExpoMpvViewRef>(null)

    const small = useAtomValue(playerMiniAtom)
    const setFullscreen = useSetAtom(playerFullscreenAtom)
    const [leaving, setLeaving] = useAtom(playerLeavingAtom)
    const landscape = window.width > window.height
    // on the way out the pages and the system bars come back as soon as the window is upright, still under the cover
    const holdsScreen = !small && !(leaving && !landscape)
    React.useLayoutEffect(() => setFullscreen(holdsScreen), [holdsScreen, setFullscreen])
    React.useEffect(() => () => {
        setFullscreen(false)
        setLeaving(false)
    }, [setFullscreen, setLeaving])
    const casting = useAtomValue(playerCastingAtom)
    const seekBack = useAtomValue(playerSeekBackAtom)
    const seekForward = useAtomValue(playerSeekForwardAtom)
    const preferences = useAtomValue(mediaCorePreferencesAtom)
    const autoNext = useAtomValue(playerAutoNextAtom)
    const autoSkip = useAtomValue(autoSkipOpeningsAtom)
    const [speed, setSpeed] = useAtom(playerStoredPlaybackRateAtom)

    const mediaId = info?.media?.id
    const progressNumber = info?.episode?.progressNumber
    const { data: skipData } = useSkipData(info?.media?.idMal, progressNumber ?? -1)
    // IntroDB adds to AniSkip (recaps, gaps, TVmaze titles); not asked when the file has chapters or the switch is off
    const introDbOn = useAtomValue(playerIntroDbSkipAtom)
    const { data: introDbData } = useIntroDbSkip(mediaId, progressNumber, introDbOn && !(info?.mkvMetadata?.chapters?.length))
    const continuity = usePlayerContinuity(info?.id, mediaId)
    const serverPlaylist = usePlayerPlaylist(offline || online ? null : info)
    const playlistManager = usePlaylistManager()
    // offline: the next saved episode of the anime, no previous
    // a running playlist: its previous/next episode, whatever plays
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
    // shown or hidden lives outside React state too: only the bars' own layers hear of it (BarsLayer), a tap on the picture
    // does not draw this whole screen again in the middle of the fade
    const [bars] = React.useState(createBarsStore)
    const [barsTime] = React.useState(() => barsTimeStore(timeStore, bars))
    // The bars' fade reads this on the UI thread; it changes with the touch, before React draws the new state
    const barsOn = useSharedValue(1)
    // with TalkBack on the bars never hide by themselves (hidden, their buttons are out of its reach)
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
    // ── Where the player is: full, the box on its anime page, or the mini player ──
    const place = usePlayerPlace({ online: !!online, mediaId, small, pip, isTablet, landscape, leaving, window, insets })
    const { owner, boxSlot, view, mini, box, fullscreen, settling } = place
    const router = useRouter()
    // the page on screen, read only by the mini player's tap: kept in a ref by RouteProbe, so a navigation does not
    // re-render the whole player
    const routeRef = React.useRef<RouteSnapshot>({ pathname: "", id: undefined })
    const [menuOpen, setMenuOpen] = React.useState(false)
    const [menuPage, setMenuPage] = React.useState<PlayerMenuPage>("main")
    // the bar button the menu hangs from in landscape
    const [menuAnchor, setMenuAnchor] = React.useState<MenuAnchor | null>(null)
    const rootRef = React.useRef<ViewRef>(null)
    // the player's own volume (top bar speaker)
    const [volume, setVolume] = useAtom(playerStoredVolumeAtom)
    const [muted, setMuted] = useAtom(playerStoredMutedAtom)
    const volumeBoost = useAtomValue(playerStoredVolumeBoostAtom)
    // "Auto play" off: a loaded episode waits paused (mpv always starts on load)
    const autoPlay = useAtomValue(playerAutoPlayVideoAtom)
    // long press = 2x on the UI thread: the held flag, the chosen rate and the pause flag the gesture reads there
    const holding = useSharedValue(false)
    const chosenRate = useSharedValue(speed)
    const pausedOnUi = useSharedValue(true)
    React.useEffect(() => {
        chosenRate.set(speed)
    }, [speed, chosenRate])
    const mpvRate = useAnimatedProps(() => ({ speed: heldRate(holding.get(), chosenRate.get()) }))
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
    // the stream broke off and was told as an error: mpv reports that end a second time (it pauses on the last frame)
    const brokeOffRef = React.useRef(false)
    // set the moment close() starts: mpv may still report the end (or a countdown tick lands) while it lets go of its
    // surface, and nothing may start after X
    const closingRef = React.useRef(false)
    const playingRef = React.useRef(false)
    // mpv keeps its pause flag across files, so an episode picked while the last one was paused would load paused: with
    // "Auto play" it starts on load instead, unless a pause came in while it loaded
    const playOnLoad = React.useRef(false)
    // the segments skipped by themselves: going back into one plays it
    const skippedRef = React.useRef(new Set<number>())
    // the playback on screen, read by close() after its wait
    const playbackRef = React.useRef(info?.id)
    // a seek's target until mpv reports it: a 2nd double tap right after the 1st starts there, not at the old time
    const pendingSeek = React.useRef<PendingSeek>(null)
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

    const { waiting, startPosition, viewKey, fileHeaders, hwdec, videoOutput, mpvOptionsSet } = useOpenOptions({ mpv, info, online, offline, continuity, progressNumber, retry })
    // a stream of one of the extension host's sources may come from the host's own server: the host stays bound while
    // it plays (full or mini player) or stays open in full. A paused mini player or a closed player holds nothing, so
    // the host's idle unbind counts (its image server still answers busy while it serves). Any other stream holds nothing
    const holdsHost = holdsHostNow(!!online && isHostProvider(online.params.provider), playing, mini)
    React.useEffect(() => holdHostWhilePlaying(holdsHost, holdHost, releaseHost), [holdsHost])
    // every mode waits for the watch history (a saved episode too: its stream may have been left later) and for the open
    // options (preroll)
    const { address, refuse } = useStreamAddress({ mpv, url: info?.streamUrl, headers: online?.headers, online: !!online, height: online?.height ?? 0, viewKey })
    const source = address && !waiting && mpvOptionsSet ? address : undefined

    // ── Server channel (not for offline episodes) ──
    const commands = React.useRef<PlayerCommands>(null)
    const origin = React.useMemo(() => online ? { playbackType: "onlinestream" as const, onlinestreamParams: online.params } : undefined, [online])
    // an online stream tells the server about itself once it has its URL (not while the page is still getting the source)
    const events = usePlayerServer(info, commands, !offline && (!online || !!info?.streamUrl), origin)
    const onlineEvents = online?.events
    const kind = playingKind(info, !!offline, !!online)
    // video-loaded with the source, video-loaded-metadata + video-can-play once mpv opened the file
    const loadEvents = usePlayerLoadEvents(info?.id, !!source, { loaded: events.loaded, metadata: events.loadedMetadata, canPlay: events.canPlay })

    // ── Offline position ──
    const savedAtRef = React.useRef(0)
    const saveOffline = React.useCallback((seconds: number, ended: boolean, watched = false, playing = false) => {
        // an episode whose file is not open yet keeps the position it has
        if (!offline || !ofOpenEpisode(openedId.current, info?.id)) return
        savedAtRef.current = seconds
        offline.savePosition({ seconds, duration: timeRef.current.duration, ended, watched, playing })
    }, [offline, info?.id])

    // ── "Save this episode" (online streams): the Go server downloads from the provider URL (no app token in it) ──
    const { mutate: download, isPending: saving } = useOfflineDownload()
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

    // ── "Keep in library" (torrent streams): the stream's torrent into the torrent client ──
    const keepStream = useKeepStream(info, !!offline, !!online)

    // ── Helpers ──
    const { overlayOpenRef, scheduleHide, showBars, hideBars, keepBars } = useBarsTimer({ setBars, playingRef, screenReader, screenReaderRef })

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

    const { message, flash } = useFlash()

    // ── Tracks ──
    const {
        tracks, audioId, subId, tracksReady, setTracksReady, setTrackMemory, mkvAudio, mkvSubs,
        selectAudio, selectSubtitle, loadTracks, refreshTracks, translation, pickSubtitle,
    } = usePlayerTracks({ mpv, info, online, offline, timeRef, sessionKey: source ? `${info?.id ?? ""}|${viewKey}` : null })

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

    // Subtitle look, applied on every load (a new view of a refreshed online stream), on every track change and whenever
    // it changes (sizes need a loaded file in mpv): the "Subtitle styles" for an ASS track, the "Caption style" for a plain
    // one (player-menu-logic subtitleLookProperties).
    // The settings' picture fit, subtitle delay and "Stronger colours" go along, here as mpv properties.
    // The sheet "Subtitles & audio" of an upright screen (player-window-layout menuWindow) covers the middle: until it closes
    // the whole picture stands above it, without the bars, so every change to the subtitle can be seen
    const sheetOpen = menuOpen && menuPage === "languages" && window.width <= window.height && !mini && !pip
    const chosenFit = useAtomValue(playerVideoFitAtom)
    const videoFit = sheetOpen && !box ? "contain" : chosenFit
    // the shown size of the decoded video, null while there is none (ambient light)
    const [videoSize, setVideoSize] = React.useState<PictureSize | null>(null)
    const ambientLight = ambientLightOf(useAtomValue(playerAmbientLightAtom))
    const frame = pip || mini ? null : box ? box.geometry.content : window
    const { aspect, setAspect, picture, posShare, subMargin, subFontSize, playingSubKind, playingSubStyles, applySubtitleStyle } =
        useSubtitleLook({ mpv, tracks, subId, mkvSubs, loaded, videoFit, frame })

    const { highlightSkips, barPieces, skipSegment } =
        useSkipSegments({ info, duration, skipData, introDbData, timeStore, playbackId, autoSkip, skippedRef, seekTo, flash })

    // ── Auto next countdown and sleep timer ──
    // Progress re-renders several times a second; the timers below depend only on their own value so they keep running
    // an episode switch is the user's (button, remote, auto next): it plays on load whatever "Auto play" says
    const switchEpisode = (which: "next" | "previous") => {
        askPlayOnLoad()
        playlist.playEpisode(which)
    }
    const endCountdown = () => {
        setCountdown(null)
        if (!closingRef.current) switchEpisode("next")
    }
    useCountdown(countdown, setCountdown, endCountdown)

    const [sleepTimer, setSleepTimer, checkSleepTimer] = useSleepTimer(() => {
        mpv.current?.pause().catch(() => {})
        // nothing starts after it: neither the episode that still loads nor the next one
        playOnLoad.current = false
        setCountdown(null)
    })

    const handleEnded = () => {
        if (endedRef.current || brokeOffRef.current) return
        // a stream the demuxer gave up on: an error (the online stream tries the next server/provider), never the end of
        // the episode with auto next
        if (endedEarly(playedRef.current.played, timeRef.current.duration)) {
            brokeOffRef.current = true
            const error = endedEarlyText(kind, t)
            // mpv's time can stand at the end now: kept, the episode would count as watched and go on from there
            const at = playedRef.current.played || startPosition
            timeRef.current = { ...timeRef.current, currentTime: at }
            saveOffline(at, false)
            setPosition(at)
            events.error(error)
            if (onlineEvents?.current) onlineEvents.current.error(error)
            else setVideoError(error)
            return
        }
        endedRef.current = true
        events.ended(autoNext)
        saveOffline(0, true, true)
        switch (endAction(sleepTimer, autoNext, playlist.hasNextEpisode, closingRef.current, !pip && AppState.currentState === "active")) {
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
    const { movePlace, rotatedRef, showBoxNextRef } = usePlaceMoves({ place, isTablet, landscape, mediaId, setMenuOpen })
    const toggleFullscreen = () => movePlace({ kind: "size-button" })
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

    // ── Gestures on the video ──
    const { hud, ripple, hold, onSurfaceLayout, onGrant, onMove, onEnd } =
        usePlayerGestures({ box, bars, showBars, hideBars, overlayOpenRef, pausedOnUi, holding, seekBy })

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

    // the frame the controls fill: the window, or the box with no system insets inside it
    const frameWidth = box ? box.geometry.content.width : window.width
    const edge = box ? { top: 0, bottom: 0, left: 0, right: 0 } : insets
    // Sizes by the player's width (control-sizes.ts); from 1000dp the tablet's values
    const vc = box ? boxControlSizes(frameWidth, box.geometry.content.height) : controlSizes(window.width)
    const barIcon = box ? Math.max(22, vc.icon) : vc.icon
    const hasVideo = !!source && loaded
    // the spinner comes only when the wait lasts; until then the play button (or the loading picture) stands still
    // an open file has no picture before its first time (paused at its start it reports one too)
    const stalled = buffering || !hasVideo || (!started && !playbackError && !videoError)
    const slow = usePictureWait({ mpv, loaded, started, setStarted, stalled })
    const spinning = stalled && slow
    useStartTimes({ id: info?.id, address: !!info?.streamUrl, handed: !!source, opened: hasVideo, picture: hasVideo && started })
    const title = playerEpisodeTitle(info?.episode?.displayTitle, progressNumber, t)
    const animeTitle = info?.media?.title?.userPreferred ?? ""

    // ── Cast: a file of the device or the core's torrent stream goes to the TV through the core's outlet;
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

    usePlayerBack({ cast: playerCast, menuOpen, fullscreen, movePlace, bars, scheduleHide, overlayOpenRef, window })
    const errorText = playbackError ?? videoError
    // the reason in the user's words; errorText itself stays the reason (suggestsOtherTorrent reads it)
    const isOnline = useIsOnline()
    const errorShown = errorText ? playerErrorText(errorText, kind, t, isOnline) : null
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
    // what broke off without a connection goes on by itself once it is back: one try, then the buttons stay
    const lostRef = React.useRef(false)
    const goOnline = React.useEffectEvent(() => {
        if (online && retryBy !== null && retryBy !== "reopen" && !closingRef.current && AppState.currentState === "active") tryAgain()
    })
    React.useEffect(() => {
        if (!errorText) lostRef.current = false
        else if (!isOnline) lostRef.current = true
        else if (lostRef.current) {
            const timer = setTimeout(() => {
                lostRef.current = false
                goOnline()
            }, BACK_ONLINE_MS)
            return () => clearTimeout(timer)
        }
    }, [errorText, isOnline])

    // Showing and hiding the bars is only their opacity, on the UI thread (no scale, no layout)
    // The faded bars draw from a hardware layer (renderToHardwareTextureAndroid), so a fade frame only blends it; without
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

    // the box has no screen edges inside it: its bars sit at its own edges
    const fillsScreen = !!box || landscape
    const barFadeTop = box ? BOX_BAR_FADE : 24
    // the scrub time stands over the row inside this layer, which cuts off what leaves it
    const barFadeBottom = 28
    const barHeight = barsHeight(frameWidth, !mini && !box, edge.bottom)
    const topBarHeight = topPad(frameWidth, fillsScreen, edge.top) + vc.button

    // a small card has no title in the picture, it stands on the page
    const smallCard = !!box && frameWidth < 560
    const manyQualities = (online?.qualities?.length ?? 0) > 1
    const languagesText = t("Subtitles & audio", "Untertitel & Ton")
    const settingsText = t("Settings", "Einstellungen")
    const barRoom = frameWidth - edge.left - edge.right - vc.padX * 2
    // beside the X: the online page has its own episode arrows over the card, every other card keeps them here
    const episodeButtons = (fullscreen || owner !== "online") && (playlist.hasPreviousEpisode || playlist.hasNextEpisode)

    const skipText = (label: string) => t(`Skip ${label}`, `${label} überspringen`)
    const skipShort = t("Skip", "Überspringen")
    const skipWidth = (text: string) => textRoom(text, smallCard ? 13 : 14, window.fontScale) + (smallCard ? 26 : 34)

    // Skip opening/ending: by itself for eight seconds when the part begins, then with the bars
    // not before the picture: it lay on "Loading the stream"
    const skipRowOn = started && countdown === null && !errorText && !mini && !pip
    const skipPart = !autoSkip && skipRowOn ? skipSegment : null
    const skipAlone = useSkipAlone(skipPart, playing)
    const skipFull = skipWidth(skipText(skipPart?.label ?? ""))
    const skipIsShort = skipShortened({ room: barRoom, smallCard, width: skipFull })
    const skipBottom = barHeight + (box ? 0 : 4)
    const skipHeight = box ? BOX_SKIP_HEIGHT : SKIP_HEIGHT
    // a long subtitle line wraps beside it while the bars are shown
    const subMarginX = sideSubtitleMargin({
        picture, frameWidth, aspect, cover: videoFit === "cover",
        side: skipPart ? edge.left + vc.padX + (skipIsShort ? skipWidth(skipShort) : skipFull) : 0,
    })

    // on a small card that width breaks a line into three, which would reach the play button: smaller while the bars are shown
    const subNarrow = smallCard && playingSubKind === "text" && subFontSize !== null && narrowSubtitle(subMarginX)
    const subScale = subNarrow && subFontSize !== null ? narrowSubtitleScale({ picture, bars: barHeight, play: vc.play, fontSize: subFontSize }) : 1
    // With the bars shown the subtitle line goes over the bottom row, down again when they fade; a picture that ends
    // over the bar keeps its line. Picture in picture and the mini player show no bars
    const barsSubMargin = (box || fullscreen) && !pip
        ? barsSubtitleMargin({
            picture, resting: subMargin, bars: barHeight, play: box ? vc.play : undefined,
            fontSize: subFontSize === null ? null : subFontSize * subScale, lines: subNarrow ? NARROW_SUB_LINES : undefined,
        }) : null

    // the skip button alone on the small card stands where the lines are: they go over it while it stands there
    const skipSubMargin = subMargin !== null && smallCard && skipAlone && !menuOpen
        ? barsSubtitleMargin({ picture, resting: subMargin, bars: skipBottom + skipHeight, fontSize: subFontSize }) : null
    // elsewhere a long line wraps beside it, as with the bars
    const restingMarginX = skipAlone && !menuOpen && skipSubMargin === null ? subMarginX : SUB_MARGIN_X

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
        const follow = () => raised() ? place(barsSubMargin, subMarginX, subScale) : place(skipSubMargin ?? subMargin, restingMarginX, 1)
        const moved = () => raised() || skipSubMargin !== null || restingMarginX !== SUB_MARGIN_X
        if (moved()) follow()
        const stop = bars.subscribe(follow)
        return () => {
            stop()
            if (moved()) place(subMargin, SUB_MARGIN_X, 1)
        }
    }, [bars, barsSubMargin, skipSubMargin, restingMarginX, subMarginX, subScale, menuCovers, loaded, subMargin, playingSubKind, posShare, applySubtitleStyle])

    // the picture above the open sheet: in fullscreen mpv moves it in its frame, the card's page scrolls to it
    const pictureAlign = sheetOpen && fullscreen ? sheetPictureAlign(window.height, picture.height, Math.max(SHEET_PICTURE_TOP, insets.top)) : 0
    React.useEffect(() => {
        if (loaded) mpv.current?.setPropertyString("video-align-y", String(pictureAlign)).catch(() => {})
    }, [loaded, pictureAlign])
    useBoxInView({ boxSlot, inBox: !!box, sheetOpen, landscape, window, insets, rotatedRef, showBoxNextRef })

    const { miniBox, pictureOuterStyle, controlsOuterStyle, bodyStyle, keepsShape, shaped, pictureMotion, bodyMotion, videoStyle } =
        usePlayerFrames({ place, pip, isTablet, landscape, window, insets, videoFit, aspect, picture, pictureAlign })

    return (<>
        <View collapsable={false} pointerEvents="none" style={pictureOuterStyle}>
        {mini && <GlassFill surface="miniPlayer" flat shape={{ borderRadius: 14 }} />}
        <Animated.View collapsable={false} style={[keepsShape ? shaped : bodyStyle, box ? { backgroundColor: "#000" } : null, pictureMotion]}>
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
                onVideoSize={({ nativeEvent: { width, height } }) => setVideoSize(width > 0 && height > 0 ? { width, height } : null)}
                pictureInPictureEnabled={canEnterPip(casting, hasVideo) && view !== "mini"}
                onPictureInPictureChange={({ nativeEvent }) => {
                    pipRef.current = nativeEvent.isActive
                    setPip(nativeEvent.isActive)
                    setAppLockPictureInPicture(nativeEvent.isActive)
                    // the countdown would stand still there
                    if (nativeEvent.isActive && countdown !== null) endCountdown()
                    // back from picture in picture: the bars show where it stands now
                    if (!nativeEvent.isActive) setPosition(timeRef.current.currentTime)
                    events.pip(nativeEvent.isActive)
                }}
                onLoad={({ nativeEvent }) => {
                    // "Auto play" only decides for the card on a page (an episode there started without a tap);
                    // fullscreen and an episode switch the user asked for play on load
                    const start = startOfLoad({
                        source, episode: playEpisodeKey(mediaId, progressNumber), autoPlay, fullscreen: view === "full",
                        playOnLoad: playOnLoad.current, startPaused: !!online?.startPaused, startPlaying: !!online?.startPlaying,
                    })
                    if (!start) return
                    brokeOffRef.current = false
                    // until the first tick the time is the place the file opens at, else 0 could be saved over it
                    // a seek from before the file was open did not reach mpv
                    const early = openedId.current === info?.id ? null : pendingSeek.current
                    const opensAt = openedId.current === info?.id ? timeRef.current.currentTime : early?.time ?? startPosition
                    if (early) mpv.current?.seekTo(early.time).catch(() => {})
                    openedId.current = info?.id
                    setLoaded(true)
                    if (nativeEvent.width > 0 && nativeEvent.height > 0) setAspect(nativeEvent.width / nativeEvent.height)
                    setBuffering(false)
                    playOnLoad.current = false
                    if (start === "pause") void mpv.current?.pause().then(syncPlaying).catch(() => {})
                    else if (start === "play") void mpv.current?.play().then(syncPlaying).catch(() => {})
                    else syncPlaying()
                    setDuration(nativeEvent.duration)
                    timeRef.current = { ...timeRef.current, currentTime: opensAt, duration: nativeEvent.duration }
                    playedRef.current = { ...playedRef.current, previous: opensAt }
                    if (online?.audio && info) keepStreamPlace(info.id, timeRef)
                    loadEvents.opened()
                    onlineEvents?.current?.loaded()
                    applySubtitleStyle()
                    void loadTracks()
                }}
                onPlaybackStateChange={({ nativeEvent }) => {
                    const { state } = nativeEvent
                    applyPlaying(isPlayingState(state, nativeEvent.isPlaying), state === "ended")
                    endedRef.current = stillEnded(endedRef.current, state)
                    brokeOffRef.current = stillEnded(brokeOffRef.current, state)
                    if (state === "ended" && ofOpenEpisode(openedId.current, info?.id)) handleEnded()
                }}
                onProgress={({ nativeEvent }) => {
                    checkSleepTimer()
                    // a late one of the last file does not count
                    if (!ofOpenEpisode(openedId.current, info?.id)) return
                    const { position: p, duration: d, bufferedPosition } = nativeEvent
                    const track = playedRef.current
                    // the seek landed, or beside its target long ago: from here mpv's own time counts again
                    if (seekOver(pendingSeek.current, p)) pendingSeek.current = null
                    const target = pendingSeek.current?.time ?? null
                    // not a place anybody watched: saved, the episode counted as watched and started at its end
                    if (brokeOffRef.current || ((target !== null || !track.seeking) && strayedToEnd(p, d, track.previous, target))) return
                    timeRef.current = { ...timeRef.current, currentTime: p, duration: d }
                    // in picture in picture too: no bars are mounted there to redraw, but skipping by itself reads this time
                    timeStore.set(seekSettling(pendingSeek.current, p) ? { buffered: bufferedPosition } : { position: p, buffered: bufferedPosition })
                    if (d > 0 && d !== duration) setDuration(d)
                    onlineEvents?.current?.time(p, bars.get())
                    if (offline && Math.abs(p - savedAtRef.current) >= OFFLINE_SAVE_EVERY_S) saveOffline(p, false)
                    // progress only ticks while mpv plays; a missed state event is caught up here
                    if (!playingRef.current) syncPlaying()
                    // a seek (also from the lock screen, which bypasses seekTo) lands where it lands
                    const played = track.seeking ? target ?? p : playedPosition(track.played, track.previous, p)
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
                    if (refuse(openedId.current === info?.id)) return
                    events.error(nativeEvent.error)
                    // an online stream first tries a fresh source, another server, then the next provider (cycler);
                    // the page shows its own error once nothing is left
                    if (onlineEvents?.current) onlineEvents.current.error(nativeEvent.error)
                    else setVideoError(nativeEvent.error)
                }}
            />
        </Animated.View>
        {/* beside the video, not around it: a parent that comes and goes would load the video again */}
        {ambientLight !== "off" && fullscreen && !pip && !casting && videoFit === "contain" &&
            <PlayerAmbientLight mode={ambientLight} playing={playing} video={loaded ? videoSize : null} alignY={pictureAlign} />}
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
                            onLayout={onSurfaceLayout}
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
                        <ErrorCard text={errorShown} small={smallCard} onClose={() => void close()}>
                            {canRetry && <ErrorButton main text={t("Try again", "Erneut versuchen")} onPress={tryAgain} />}
                            {offerTorrents && pickAnotherTorrent && (
                                <ErrorButton text={t("Pick another torrent", "Anderen Torrent wählen")} onPress={() => pickAnotherTorrent(() => void close())} />
                            )}
                            {manyQualities && <ErrorButton text={t("Other quality", "Andere Qualität")} onPress={() => openMenu("quality", null)} />}
                            {/* the anime page has the source's list; the card already stands on it */}
                            {!!online && !online.pageGone && !box && (
                                <ErrorButton text={t("Other source", "Andere Quelle")} onPress={() => movePlace({ kind: "size-button" })} />
                            )}
                        </ErrorCard>
                    )}

                    <PlayerNotes ripple={ripple} hud={hud} message={message} inBox={!!box} messageTop={topBarHeight + (castPill ? 56 : box ? 4 : 8)} pop={pop} unpop={unpop} />

                    {/* Top bar */}
                    <BarsLayer bars={bars} fade={fadeStyle} onTouchStart={scheduleHide} style={{
                        position: "absolute", left: 0, right: 0, top: 0,
                        paddingTop: topPad(frameWidth, fillsScreen, edge.top), paddingLeft: edge.left + vc.padX, paddingRight: edge.right + vc.padX, paddingBottom: barFadeTop,
                        backgroundImage: "linear-gradient(to bottom, rgba(0,0,0,0.62), rgba(0,0,0,0.26) 62%, transparent)",
                    }}>
                        {/* Quality, speed, picture in picture, the TV and the volume are in the settings. What needs the video has its place
                            from the start, dimmed until then. */}
                        <BarSizeContext value={vc.button}><BarDiscContext value>
                        <View className="flex-row items-center" style={{ minHeight: vc.button, gap: BAR_GAP }}>
                            <BarButton label={t("Close player", "Player schließen")} onPress={() => void close()}><X size={barIcon} color="#fff" /></BarButton>
                            {episodeButtons && <>
                                <BarButton label={t("Previous episode", "Vorherige Folge")} disabled={!playlist.hasPreviousEpisode} onPress={() => switchEpisode("previous")}>
                                    <SkipBack size={barIcon - 2} color="#fff" />
                                </BarButton>
                                <BarButton label={t("Next episode", "Nächste Folge")} disabled={!playlist.hasNextEpisode} onPress={() => switchEpisode("next")}>
                                    <SkipForward size={barIcon - 2} color="#fff" />
                                </BarButton>
                            </>}
                            <View className="min-w-0 flex-1" pointerEvents="none">
                                {!smallCard && <>
                                    {!!animeTitle && <Text numberOfLines={1} className="text-white/70" style={{ fontSize: vc.titleText * 0.9 }}>{animeTitle}</Text>}
                                    {!!title && <Text numberOfLines={1} className="font-semibold text-white" style={{ fontSize: vc.titleText + 1 }}>{title}</Text>}
                                </>}
                            </View>
                            <BarButton label={languagesText} disabled={!hasVideo} onPress={button => openMenu("languages", button)}>
                                <SubtitlesAudioIcon size={barIcon} color="#fff" />
                            </BarButton>
                            <BarButton label={settingsText} onPress={button => openMenu("main", button)}><Settings size={barIcon} color="#fff" /></BarButton>
                        </View>
                        </BarDiscContext></BarSizeContext>
                    </BarsLayer>

                    {/* "Playing on …": stays while the bars hide, the phone is paused while the TV plays */}
                    {castPill && (
                        <Animated.View entering={pop} exiting={unpop} pointerEvents="box-none" className="absolute left-0 right-0 items-center"
                            style={{ top: topBarHeight + 8 }}>
                            <CastPill device={playerCast.state.device ?? ""} onPress={() => playerCast.setOpen(true)} />
                        </Animated.View>
                    )}

                    {/* Centre: −5, play/pause, +10, exactly in the middle of the frame in every size
                        (no insets, no bars counted) */}
                    {!errorText && (
                        <View pointerEvents="box-none" style={{
                            position: "absolute", left: 0, top: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center",
                        }}>
                            {/* only the row is the fading layer: over the whole picture it cost a screen of texture */}
                            <BarsLayer bars={bars} fade={fadeStyle} onTouchStart={scheduleHide} style={{ flexDirection: "row", alignItems: "center", gap: vc.centerGap }}>
                                {/* until the file is open the spinner stands here; the row keeps its width */}
                                {hasVideo
                                    ? <CenterButtons sizes={vc} playing={playing} spinning={spinning} back={seekBack} forward={seekForward}
                                        onSeek={s => { seekBy(s); showBars() }} onTogglePlay={() => { togglePlay(); showBars() }} />
                                    : <View style={{ width: vc.seek * 2 + vc.play + vc.centerGap * 2, height: vc.play }} />}
                            </BarsLayer>
                            {spinning && (
                                <PlayerLoading loadingState={loadingState} torrent={torrentStream} midStream={hasVideo && started} below={vc.play / 2 + 8} />
                            )}
                        </View>
                    )}

                    {/* The auto next countdown: in line with the bar's right edge (its padding and the screen's inset), 12dp above its
                        row of buttons, so it never touches the size button */}
                    {countdown !== null && (
                        <CountdownPill seconds={countdown} still={reduceMotion} place={{ right: edge.right + vc.padX, bottom: barHeight + (box ? 4 : 12) }}
                            onCancel={() => setCountdown(null)} onPlayNow={() => { setCountdown(null); switchEpisode("next") }} />
                    )}

                    {/* Bottom bar */}
                    <BarsLayer bars={bars} fade={fadeStyle} onTouchStart={scheduleHide} style={{
                        position: "absolute", left: 0, right: 0, bottom: 0,
                        paddingTop: barFadeBottom, paddingBottom: bottomPad(frameWidth, !box, edge.bottom), paddingLeft: edge.left + vc.padX, paddingRight: edge.right + vc.padX,
                        backgroundImage: "linear-gradient(to top, rgba(0,0,0,0.72), rgba(0,0,0,0.3) 62%, transparent)",
                    }}>
                        <View className="flex-row items-center" style={{ height: barHeight - bottomPad(frameWidth, !box, edge.bottom) }}>
                        <TimeTextButton timeStore={barsTime} duration={duration} remainingMode={remainingMode} fontSize={vc.timeText} onPress={flipRemaining} />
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
                                keepBars()
                            }}
                            onScrubEnd={target => {
                                if (target !== null && !barWoken.current) seekTo(target)
                                barWoken.current = false
                                // the seek never leaves a playing video paused
                                if (playAfterBarSeek(playingAtBarTouch.current, target)) mpv.current?.play().catch(() => {})
                                scheduleHide()
                            }}
                        />
                        {/* fullscreen <-> the box on the anime page (else the mini player) */}
                        <BarSizeContext value={vc.button}>
                            <BarButton label={fullscreen ? t("Exit fullscreen", "Vollbild beenden") : t("Fullscreen", "Vollbild")} onPress={toggleFullscreen}>
                                {fullscreen ? <Minimize size={barIcon} color="#fff" /> : <Maximize size={barIcon} color="#fff" />}
                            </BarButton>
                        </BarSizeContext>
                        </View>
                    </BarsLayer>

                    {/* Over the time bar, at the left */}
                    {!!skipPart && (
                        <SkipPill bars={bars} covered={menuOpen} alone={skipAlone} still={reduceMotion} place={{ left: edge.left + vc.padX, bottom: skipBottom }} height={skipHeight} small={smallCard}
                            label={skipText(skipPart.label)} text={skipIsShort ? skipShort : skipText(skipPart.label)}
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

        {/* Menus over the whole window, also from the box; above the bar and rail while open */}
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
                onAudio={track => {
                    selectAudio(track)
                    if (online?.audio && track.lang) onlineEvents?.current?.audio(track.lang, true)
                }}
                streamLanguages={online?.audio}
                onStreamLanguage={online?.pageGone && !online.sources ? undefined : language => onlineEvents?.current?.audio(language, false)}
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
