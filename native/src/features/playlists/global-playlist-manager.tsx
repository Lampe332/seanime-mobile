import type { AnimePlaylist, PlaylistEpisode } from "@/api/types"
import { coreHearPlaylist } from "@/api/client/core-switch"
import { useAnimeEntryData } from "@/api/hooks/anime-entries.hooks"
import { useNavBarHeight } from "@/components/navigation/use-nav-items"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Dialog, Sheet } from "@/components/ui/sheet/sheet"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/language/app-language"
import { logger, useLatestFunction } from "@/lib/helpers/debug"
import { usePathname, useRouter } from "@/lib/nav/navigation"
import { useThemeColors } from "@/lib/theme/appearance"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { usesAndroidBuiltInPlayer, useCurrentDevicePlaybackSettings } from "@/state/playback.atoms"
import { useAutoPlaySelectedTorrent } from "@/features/autoplay/logic/autoplay.atoms"
import { playerSessionAtom } from "@/features/player/logic/native-player.atoms"
import { playerBoxSlotAtom, playerNowAtom } from "@/features/player/player-box"
import { miniFrame, miniPlayerShown, playlistButtonBottom } from "@/features/player/logic/player-chrome"
import { playerFullscreenAtom, playerMiniAtom } from "@/features/player/logic/player.atoms"
import { playingEpisodeText, playlistEpisodeKey, samePlaylistEpisode } from "@/features/playlists/logic/mobile-playlist-state"
import {
    type PlaylistDirection,
    playlistFileMethod,
    playlistNeighbours,
    playlistSourceText,
    playlistStart,
} from "@/features/playlists/logic/playlist-playback"
import { useWebsocketMessageListener } from "@/state/handle-websockets"
import { useServerStatus } from "@/state/use-server-status"
import { useHandleStartDebridStream } from "@/features/entry/debrid-stream/logic/use-debrid-stream"
import { TorrentSearchPhone } from "@/features/entry/torrent-search/torrent-search-phone"
import { torrentSearchSelectionAtom, torrentSearchSelectionEpisodeAtom } from "@/features/entry/torrent-search/logic/torrent-search.atoms"
import { useHandleStartTorrentStream } from "@/features/entry/torrent-stream/logic/use-torrent-stream"
import {
    debridStreamAutoSelectFileAtom,
    torrentStreamAutoSelectFileAtom,
    useTorrentSearchSelectedStreamEpisode,
} from "@/features/entry/torrent-stream/logic/torrent-stream.atoms"
import { useHandlePlayMedia } from "@/features/entry/logic/use-play-media"
import { useMediastreamActiveOnDevice } from "@/features/mediastream/logic/mediastream.atoms"
import { clientIdAtom, websocketConnectedAtom } from "@/shell/websocket-provider"
import { Image } from "expo-image"
import { atom, useAtom, useAtomValue, useSetAtom } from "jotai"
import ListVideo from "lucide-react-native/icons/list-video"
import RefreshCw from "lucide-react-native/icons/refresh-cw"
import SkipBack from "lucide-react-native/icons/skip-back"
import SkipForward from "lucide-react-native/icons/skip-forward"
import X from "lucide-react-native/icons/x"
import React from "react"
import { Pressable, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const log = logger("PLAYLIST MANAGER")

const playlistAtom = atom<AnimePlaylist | null>(null)
const runningEpisodeAtom = atom<PlaylistEpisode | null>(null)
/** The direction waiting for "update the progress?" */
const progressQuestionAtom = atom<PlaylistDirection | null>(null)
const requestPendingAtom = atom(false)

/** The core needs a moment to change the episode; a second tap in that time would skip one */
const REQUEST_LOCK_MS = 2500
let unlockTimer: ReturnType<typeof setTimeout> | undefined

const requestEpisodeAtom = atom(null, (_get, set, which: PlaylistDirection, isCurrentCompleted: boolean) => {
    clearTimeout(unlockTimer)
    set(requestPendingAtom, true)
    unlockTimer = setTimeout(() => set(requestPendingAtom, false), REQUEST_LOCK_MS)
    coreHearPlaylist({ type: "play-episode", payload: { which, isCurrentCompleted } })
})

const stopPlaylistAtom = atom(null, (_get, set) => {
    clearTimeout(unlockTimer)
    set(requestPendingAtom, false)
    coreHearPlaylist({ type: "stop-playlist" })
})

/** The running playlist, for the pages and the player that go on in it */
export function usePlaylistManager() {
    const t = useTr()
    const currentPlaylist = useAtomValue(playlistAtom)
    const running = useAtomValue(runningEpisodeAtom)
    const pending = useAtomValue(requestPendingAtom)
    const clientId = useAtomValue(clientIdAtom)
    const setQuestion = useSetAtom(progressQuestionAtom)
    const requestEpisode = useSetAtom(requestEpisodeAtom)
    const { downloadedMediaPlayback, torrentStreamingPlayback } = useCurrentDevicePlaybackSettings()
    const { activeOnDevice } = useMediastreamActiveOnDevice()
    const { next, previous } = playlistNeighbours(currentPlaylist, running)

    return {
        currentPlaylist,
        nextPlaylistEpisode: next,
        prevPlaylistEpisode: previous,
        startPlaylist: (playlist: AnimePlaylist) => {
            toast.info(t("Starting playlist…", "Playlist wird gestartet …"))
            coreHearPlaylist({
                type: "start-playlist",
                payload: {
                    clientId,
                    dbId: playlist.dbId,
                    localFilePlaybackMethod: playlistFileMethod(downloadedMediaPlayback, {
                        builtIn: usesAndroidBuiltInPlayer(downloadedMediaPlayback),
                        mediastream: !!activeOnDevice,
                    }),
                    streamPlaybackMethod: torrentStreamingPlayback,
                },
            })
        },
        playEpisode: (which: PlaylistDirection, isCurrentCompleted: boolean) => {
            if (pending) return
            // a completed episode leaves the core no progress to set
            if (isCurrentCompleted) requestEpisode(which, false)
            else setQuestion(which)
        },
    }
}

/** Starts what the core names next, the way the episode is watched */
function useStartPlaylistEpisode() {
    const t = useTr()
    const router = useRouter()
    const serverStatus = useServerStatus()
    const torrentFile = useAtomValue(torrentStreamAutoSelectFileAtom)
    const debridFile = useAtomValue(debridStreamAutoSelectFileAtom)
    const setSearchSelection = useSetAtom(torrentSearchSelectionAtom)
    const setSearchEpisode = useSetAtom(torrentSearchSelectionEpisodeAtom)
    const { setTorrentSearchStreamEpisode } = useTorrentSearchSelectedStreamEpisode()
    const { autoPlayTorrent, setAutoPlayTorrent } = useAutoPlaySelectedTorrent()
    const { playMediaFile } = useHandlePlayMedia()
    const torrentStream = useHandleStartTorrentStream()
    const debridStream = useHandleStartDebridStream()

    return (playlistEpisode: PlaylistEpisode) => {
        const start = playlistStart(playlistEpisode, {
            torrent: { autoSelect: !!serverStatus?.torrentstreamSettings?.autoSelect, autoSelectFile: torrentFile },
            debrid: { autoSelect: !!serverStatus?.debridSettings?.streamAutoSelect, autoSelectFile: debridFile },
            picked: autoPlayTorrent,
        })
        switch (start.how) {
            case "file":
                playMediaFile(start.file)
                break
            case "auto":
                (start.source === "torrent" ? torrentStream : debridStream).handleAutoSelectStream(start.episode)
                break
            case "batch": {
                const { episode, picked: { torrent, entry }, fileIndex, batchEpisodeFiles } = start
                if (start.source === "debrid") {
                    debridStream.handleStreamSelection({ ...episode, torrent, chosenFileId: "", batchEpisodeFiles: undefined })
                    break
                }
                torrentStream.handleStreamSelection({ ...episode, torrent, chosenFileIndex: fileIndex, batchEpisodeFiles })
                if (batchEpisodeFiles) setAutoPlayTorrent(torrent, entry, batchEpisodeFiles)
                break
            }
            case "sheet":
                setSearchEpisode(start.episodeNumber)
                setTorrentSearchStreamEpisode(start.episode)
                setSearchSelection(start.selection)
                break
            case "online":
                router.push(start.href)
                break
            case "none":
                toast.error(t(
                    "This episode has no source. Choose another one in the playlist or remove the episode.",
                    "Diese Folge hat keine Quelle. Wähle in der Playlist eine andere oder entferne die Folge.",
                ))
        }
    }
}

type PlaylistEvent =
    | { type: "current-playlist", payload?: { playlist?: AnimePlaylist | null, playlistEpisode?: PlaylistEpisode | null } }
    | { type: "playing-episode" }
    | { type: "play-episode", payload?: { playlistEpisode?: PlaylistEpisode | null } }

/** Follows the playlist the core runs and shows its button and sheet. Once, over all pages. */
export function GlobalPlaylistManager() {
    const t = useTr()
    const connected = useAtomValue(websocketConnectedAtom)
    const [playlist, setPlaylist] = useAtom(playlistAtom)
    const setRunning = useSetAtom(runningEpisodeAtom)
    const setSearchSelection = useSetAtom(torrentSearchSelectionAtom)
    const { setTorrentSearchStreamEpisode } = useTorrentSearchSelectedStreamEpisode()
    const startEpisode = useStartPlaylistEpisode()

    React.useEffect(() => {
        coreHearPlaylist({ type: "current-playlist" })
    }, [connected])

    const onMessage = useLatestFunction((event: PlaylistEvent) => {
        switch (event.type) {
            case "current-playlist":
                setPlaylist(event.payload?.playlist ?? null)
                setRunning(event.payload?.playlistEpisode ?? null)
                break
            case "playing-episode":
                setTorrentSearchStreamEpisode(null)
                setSearchSelection(undefined)
                break
            case "play-episode": {
                const episode = event.payload?.playlistEpisode
                if (!episode) return
                setRunning(episode)
                toast.info(playingEpisodeText(episode.episode, t))
                startEpisode(episode)
            }
        }
    })
    useWebsocketMessageListener<PlaylistEvent>({ type: "playlist", onMessage })

    if (!playlist) return null
    return (
        <>
            <PlaylistTorrentSheet />
            <ProgressQuestion />
            <PlaylistControls playlist={playlist} />
        </>
    )
}

/** Picks the torrent of an episode while no anime page is open; that page has its own sheet on the same state */
function PlaylistTorrentSheet() {
    const pathname = usePathname()
    const { torrentSearchStreamEpisode } = useTorrentSearchSelectedStreamEpisode()
    const { data: entry } = useAnimeEntryData(torrentSearchStreamEpisode?.baseAnime?.id)
    return entry && pathname !== "/entry" ? <TorrentSearchPhone entry={entry} /> : null
}

function ProgressQuestion() {
    const t = useTr()
    const [question, setQuestion] = useAtom(progressQuestionAtom)
    const pending = useAtomValue(requestPendingAtom)
    const requestEpisode = useSetAtom(requestEpisodeAtom)

    const answer = (completed: boolean) => {
        if (!question) return
        setQuestion(null)
        if (pending) return
        log.info("Sending play episode event", question, completed)
        requestEpisode(question, completed)
    }

    return (
        <Dialog
            open={!!question}
            onOpenChange={open => {
                if (!open) setQuestion(null)
            }}
            title={t("Update progress?", "Fortschritt aktualisieren?")}
            description={t("Do you want to update the progress of the current episode?", "Möchtest du den Fortschritt der aktuellen Folge aktualisieren?")}
            footer={<>
                <Button intent="secondary" disabled={pending} onPress={() => answer(false)}>{t("No", "Nein")}</Button>
                <Button disabled={pending} onPress={() => answer(true)}>{t("Yes", "Ja")}</Button>
            </>}
        />
    )
}

function PlaylistControls({ playlist }: { playlist: AnimePlaylist }) {
    const t = useTr()
    const colors = useThemeColors()
    const [open, setOpen] = React.useState(false)
    const playerActive = useAtomValue(playerSessionAtom).active
    // an online episode runs outside that session: in fullscreen the button lay on the player's own fullscreen button
    const fullscreen = useAtomValue(playerFullscreenAtom)
    const running = useAtomValue(runningEpisodeAtom)
    const pending = useAtomValue(requestPendingAtom)
    const stopPlaylist = useSetAtom(stopPlaylistAtom)
    const { nextPlaylistEpisode, prevPlaylistEpisode, playEpisode } = usePlaylistManager()

    return (
        <>
            {!playerActive && !fullscreen && <PlaylistButton open={open} onPress={() => setOpen(!open)} />}
            <Sheet
                open={open && !playerActive}
                onOpenChange={setOpen}
                title={playlist.name || t("Playing playlist", "Laufende Playlist")}
                footer={
                    <View className="flex-1 flex-row items-center">
                        <Button
                            intent="icon"
                            accessibilityLabel={t("Previous episode", "Vorherige Folge")}
                            disabled={!prevPlaylistEpisode || pending}
                            onPress={() => playEpisode("previous", false)}
                        >
                            <SkipBack size={22} color={colors.smText} />
                        </Button>
                        <View className="flex-1" />
                        <Button
                            intent="text"
                            labelClassName="text-sm-danger"
                            onPress={() => {
                                stopPlaylist()
                                setOpen(false)
                            }}
                        >
                            {t("Stop playlist", "Playlist stoppen")}
                        </Button>
                        <View className="flex-1" />
                        <Button
                            intent="icon"
                            accessibilityLabel={t("Next episode", "Nächste Folge")}
                            disabled={!nextPlaylistEpisode || pending}
                            onPress={() => playEpisode("next", false)}
                        >
                            <SkipForward size={22} color={colors.smText} />
                        </Button>
                    </View>
                }
            >
                <Button
                    intent="secondary"
                    wrapperClassName="mb-3"
                    leftIcon={<RefreshCw size={18} color={colors.smText} />}
                    disabled={pending}
                    onPress={() => coreHearPlaylist({ type: "reopen-episode" })}
                >
                    {t("Reopen episode", "Folge erneut öffnen")}
                </Button>
                <View className="gap-2">
                    {playlist.episodes?.map(ep => (
                        <EpisodeRow key={playlistEpisodeKey(ep)} item={ep} running={samePlaylistEpisode(ep, running)} />
                    ))}
                </View>
            </Sheet>
        </>
    )
}

/** Round button over the pages, above the mini player while that shows */
function PlaylistButton({ open, onPress }: { open: boolean, onPress: () => void }) {
    const t = useTr()
    const colors = useThemeColors()
    const { width } = useWindowDimensions()
    const insets = useSafeAreaInsets()
    const { rail } = useTabletLayout()
    const navBar = useNavBarHeight()
    const mini = miniPlayerShown(useAtomValue(playerMiniAtom), useAtomValue(playerNowAtom), useAtomValue(playerBoxSlotAtom)?.owner)
    const Icon = open ? X : ListVideo

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Open playing playlist", "Laufende Playlist öffnen")}
            onPress={onPress}
            className="absolute right-4 h-14 w-14 items-center justify-center rounded-full bg-sm-text active:bg-sm-text-muted"
            style={{
                bottom: playlistButtonBottom({
                    rail,
                    navBar,
                    insetBottom: insets.bottom,
                    mini: mini ? miniFrame({ width, rail, navBar, insets }) : null,
                }),
                shadowColor: colors.background,
                shadowOpacity: 0.45,
                shadowRadius: 14,
                elevation: 10,
            }}
        >
            <Icon size={24} color={colors.background} />
        </Pressable>
    )
}

function EpisodeRow({ item, running }: { item: PlaylistEpisode, running: boolean }) {
    const t = useTr()
    const { hideAnimeSpoilers, hideAnimeSpoilerThumbnails } = useThemeSettings()
    const { episode, isCompleted } = item
    const image = episode?.episodeMetadata?.image
    const source = playlistSourceText(item, t)

    return (
        <View
            accessibilityState={{ selected: running }}
            className={cn(
                "flex-row gap-3 rounded-surface-sm border px-2.5 py-2",
                running ? "border-sm-accent-line bg-sm-accent-soft" : "border-transparent bg-sm-surface-raised",
            )}
        >
            <View className="h-12 w-12 overflow-hidden rounded-md bg-sm-surface-control">
                {!!image && (
                    <Image
                        source={{ uri: image }}
                        contentFit="cover"
                        blurRadius={!isCompleted && hideAnimeSpoilers && hideAnimeSpoilerThumbnails ? 12 : 0}
                        style={{ width: 48, height: 48, opacity: isCompleted ? 0.1 : 1 }}
                    />
                )}
            </View>
            <View className="min-w-0 flex-1 gap-0.5">
                <Text numberOfLines={2} className="text-sm text-sm-text-muted">{episode?.baseAnime?.title?.userPreferred}</Text>
                <Text>
                    {episode?.baseAnime?.format === "MOVIE"
                        ? t("Movie", "Film")
                        : t(`Episode ${episode?.episodeNumber}`, `Folge ${episode?.episodeNumber}`)}
                </Text>
                {!!source && <Text numberOfLines={1} className="text-xs text-sm-text-muted">{source}</Text>}
            </View>
        </View>
    )
}
