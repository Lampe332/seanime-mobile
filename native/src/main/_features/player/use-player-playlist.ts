import { useGetAnimeEpisodeCollection } from "@/api/hooks/anime.hooks"
import { useGetAnimeEntry } from "@/api/hooks/anime_entries.hooks"
import type { Anime_Episode, NativePlayer_PlaybackInfo } from "@/api/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import { useRouter } from "@/lib/navigation"
import { useAutoPlaySelectedTorrent, useSetTorrentstreamAutoplayInfo } from "@/main/_features/autoplay/autoplay.atoms"
import { getBatchSelectionParams } from "@/main/_features/autoplay/batches"
import { useHandleStartDebridStream } from "@/main/entry/_containers/debrid-stream/_lib/handle-debrid-stream"
import { __torrentSearch_selectionAtom, __torrentSearch_selectionEpisodeAtom } from "@/main/entry/_containers/torrent-search/torrent-search.atoms"
import { useHandleStartTorrentStream } from "@/main/entry/_containers/torrent-stream/_lib/handle-torrent-stream"
import {
    __debridStream_autoSelectFileAtom,
    __debridStream_currentSessionAutoSelectAtom,
    __torrentStream_autoSelectFileAtom,
    __torrentStream_currentSessionAutoSelectAtom,
    useTorrentSearchSelectedStreamEpisode,
} from "@/main/entry/_containers/torrent-stream/torrent-stream.atoms"
import { useHandlePlayMedia } from "@/main/entry/_lib/handle-play-media"
import { useAtomValue, useSetAtom } from "jotai"
import { useMemo } from "react"
import { askPlayOnLoad, dropPlayOnLoad, playEpisodeKey } from "./player-chrome"
import { episodesAround } from "./player-logic"
import type { StreamStart } from "./player-restart"
import { player_miniAtom } from "./player.atoms"

type StreamKind = StreamStart["kind"]
type StreamEpisode = { mediaId: number, episodeNumber: number, aniDBEpisode: string }

function refuse(message: string) {
    dropPlayOnLoad()
    toast.error(message)
}

/** Opens the torrent sheet on the anime's page, the player shrinks meanwhile */
function useChooseTorrent() {
    const router = useRouter()
    const setSelection = useSetAtom(__torrentSearch_selectionAtom)
    const setSelectionEpisode = useSetAtom(__torrentSearch_selectionEpisodeAtom)
    const { setTorrentSearchStreamEpisode } = useTorrentSearchSelectedStreamEpisode()
    const setMini = useSetAtom(player_miniAtom)
    const picksFile = {
        torrent: useAtomValue(__torrentStream_autoSelectFileAtom),
        debrid: useAtomValue(__debridStream_autoSelectFileAtom),
    }

    return (kind: StreamKind, mediaId: number, episode: Anime_Episode) => {
        // bound to this episode: closed without a choice, no other one starts by itself later
        askPlayOnLoad(playEpisodeKey(mediaId, episode.progressNumber))
        setSelectionEpisode(episode.episodeNumber)
        setTorrentSearchStreamEpisode(episode)
        setSelection(picksFile[kind] ? `${kind}stream-select` : `${kind}stream-select-file`)
        setMini(true)
        router.push(`/entry?id=${mediaId}`)
    }
}

/** The episodes before and after the running one. A global playlist and watch parties are the player screen's own business */
export function usePlayerPlaylist(info: NativePlayer_PlaybackInfo | null) {
    const mediaId = info?.media?.id
    const type = info?.streamType
    const isFile = type === "localfile" || type === "nakama"

    const { data: entry } = useGetAnimeEntry(mediaId)
    const { data: collection } = useGetAnimeEpisodeCollection(mediaId)
    const episodes = useMemo<Anime_Episode[]>(
        () => (isFile ? entry?.episodes?.filter(episode => episode.type === "main") : collection?.episodes) ?? [],
        [isFile, entry, collection],
    )
    const around = episodesAround(episodes, info?.episode)

    const { playMediaFile } = useHandlePlayMedia()
    const torrentStream = useHandleStartTorrentStream()
    const debridStream = useHandleStartDebridStream()
    const picksItself = {
        torrent: useAtomValue(__torrentStream_currentSessionAutoSelectAtom),
        debrid: useAtomValue(__debridStream_currentSessionAutoSelectAtom),
    }
    const { autoPlayTorrent, setAutoPlayTorrent } = useAutoPlaySelectedTorrent()
    const setAutoplayInfo = useSetTorrentstreamAutoplayInfo()
    const chooseTorrent = useChooseTorrent()

    const autoSelect = (kind: StreamKind, stream: StreamEpisode) =>
        (kind === "torrent" ? torrentStream : debridStream).handleAutoSelectStream(stream)

    /** What follows once the episode that starts now is over */
    function planNext(started: Anime_Episode) {
        if (!entry) return
        const following = episodesAround(episodes, started).next
        setAutoplayInfo(following?.aniDBEpisode ? {
            allEpisodes: episodes,
            entry,
            episodeNumber: following.episodeNumber,
            aniDBEpisode: following.aniDBEpisode,
            type: "torrentstream",
        } : null)
    }

    function playFromBatch(kind: StreamKind, stream: StreamEpisode, episode: Anime_Episode, picked: NonNullable<typeof autoPlayTorrent>) {
        const { torrent } = picked
        const { fileIndex, batchEpisodeFiles } = getBatchSelectionParams(picked.batchFiles, stream.episodeNumber, stream.aniDBEpisode)
        if (kind === "debrid") {
            const known = fileIndex !== undefined
            debridStream.handleStreamSelection({
                ...stream,
                torrent,
                chosenFileId: known ? String(fileIndex) : "",
                batchEpisodeFiles: known ? batchEpisodeFiles : undefined,
            })
            return
        }
        torrentStream.handleStreamSelection({ ...stream, torrent, chosenFileIndex: fileIndex, batchEpisodeFiles })
        if (batchEpisodeFiles) setAutoPlayTorrent(torrent, picked.entry, batchEpisodeFiles)
        planNext(episode)
    }

    function streamEpisode(kind: StreamKind, animeId: number, episode: Anime_Episode) {
        const { episodeNumber, aniDBEpisode } = episode
        if (!aniDBEpisode) return refuse(tr("This episode can't be streamed", "Diese Folge lässt sich nicht streamen"))
        const stream = { mediaId: animeId, episodeNumber, aniDBEpisode }
        if (picksItself[kind]) {
            autoSelect(kind, stream)
            if (kind === "torrent") planNext(episode)
        } else if (autoPlayTorrent?.torrent.isBatch && autoPlayTorrent.entry.mediaId === animeId) {
            playFromBatch(kind, stream, episode, autoPlayTorrent)
        } else {
            chooseTorrent(kind, animeId, episode)
        }
    }

    function playEpisode(which: "previous" | "next") {
        const episode = around[which]
        if (!episode || !entry) return dropPlayOnLoad()
        if (isFile) {
            const path = episode.localFile?.path
            if (!path) return refuse(tr("Local file not found", "Lokale Datei nicht gefunden"))
            playMediaFile({ path, episode, mediaId: entry.mediaId })
        } else if (type === "torrent" || type === "debrid") {
            streamEpisode(type, entry.mediaId, episode)
        }
    }

    /** Starts a stream that failed once more, the way it was started */
    function restart(start: StreamStart) {
        const { mediaId, episodeNumber, aniDBEpisode, torrent, batchEpisodeFiles } = start.request
        const stream = { mediaId, episodeNumber, aniDBEpisode }
        if (start.request.autoSelect || !torrent) return autoSelect(start.kind, stream)
        if (start.kind === "torrent") {
            torrentStream.handleStreamSelection({ ...stream, torrent, batchEpisodeFiles, chosenFileIndex: start.request.fileIndex })
        } else {
            debridStream.handleStreamSelection({ ...stream, torrent, batchEpisodeFiles, chosenFileId: start.request.fileId })
        }
    }

    return { hasNextEpisode: !!around.next, hasPreviousEpisode: !!around.previous, playEpisode, restart }
}
