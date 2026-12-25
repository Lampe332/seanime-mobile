import type { Anime_Entry, Anime_Episode } from "@/api/types"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/app-language"
import { logger } from "@/lib/helpers/debug"
import { useAutoPlaySelectedTorrent, useSetTorrentstreamAutoplayInfo } from "@/main/_features/autoplay/autoplay.atoms"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { __torrentSearch_selectionAtom, __torrentSearch_selectionEpisodeAtom } from "@/main/entry/_containers/torrent-search/torrent-search.atoms"
import { StreamPage, useStreamPage } from "@/main/entry/_containers/torrent-stream/_components/stream-page"
import { useHandleStartTorrentStream } from "@/main/entry/_containers/torrent-stream/_lib/handle-torrent-stream"
import { nextStreamEpisode, torrentBatchStreamOf } from "@/main/entry/_containers/torrent-stream/_lib/stream-page"
import {
    __torrentStream_autoSelectChoiceAtom,
    __torrentStream_autoSelectFileAtom,
    __torrentStream_currentSessionAutoSelectAtom,
    useTorrentSearchSelectedStreamEpisode,
} from "@/main/entry/_containers/torrent-stream/torrent-stream.atoms"
import { type ForcePlaybackMethod, useForcePlaybackMethod } from "@/main/entry/_lib/handle-play-media"
import { useAtomValue, useSetAtom } from "jotai"
import React from "react"

const log = logger("TORRENTSTREAM")

/** The torrent source of an anime page: a tap starts right away or opens the torrent sheet */
export function TorrentStreamPage({ entry, bottomSection }: { entry: Anime_Entry, bottomSection?: React.ReactNode }) {
    const t = useTr()
    const { mediaId } = entry
    const page = useStreamPage(entry, {
        setting: useServerStatus()?.torrentstreamSettings?.autoSelect,
        choiceAtom: __torrentStream_autoSelectChoiceAtom,
        sessionAtom: __torrentStream_currentSessionAutoSelectAtom,
    })
    const allEpisodes = page.collection.data?.episodes

    const autoSelectFile = useAtomValue(__torrentStream_autoSelectFileAtom)
    const setSearchSelection = useSetAtom(__torrentSearch_selectionAtom)
    const setSearchEpisode = useSetAtom(__torrentSearch_selectionEpisodeAtom)
    const { setTorrentSearchStreamEpisode } = useTorrentSearchSelectedStreamEpisode()
    const setAutoplayInfo = useSetTorrentstreamAutoplayInfo()
    const { setAutoPlayTorrent } = useAutoPlaySelectedTorrent()
    const { forcePlaybackMethodFn } = useForcePlaybackMethod()
    const { handleStreamSelection, handleAutoSelectStream, isPending } = useHandleStartTorrentStream()

    const planNextEpisode = (episode: Anime_Episode) => {
        const next = nextStreamEpisode({ episode, allEpisodes, entry, type: "torrentstream" })
        if (next === undefined) return
        log.info("Auto select, Next episode", next?.episodeNumber)
        setAutoplayInfo(next)
    }

    const autoStart = (episode: Anime_Episode) => {
        if (isPending || !allEpisodes) return
        const { episodeNumber, aniDBEpisode } = episode
        if (!aniDBEpisode) {
            toast.error(t("This episode can't be streamed", "Diese Folge lässt sich nicht streamen"))
            return
        }
        handleAutoSelectStream({ mediaId, episodeNumber, aniDBEpisode })
        planNextEpisode(episode)
    }

    /** false when the user has to choose in the sheet */
    const startFromBatch = ({ episodeNumber, aniDBEpisode }: Anime_Episode, method?: ForcePlaybackMethod) => {
        const { batch } = page
        if (!batch?.torrent || !aniDBEpisode) return false
        setAutoPlayTorrent(batch.torrent, entry, batch.batchEpisodeFiles)
        const stream = torrentBatchStreamOf({ batch, episodeNumber, aniDBEpisode, autoSelectFile })
        if (!stream) return false
        forcePlaybackMethodFn(method, () => handleStreamSelection({ mediaId, episodeNumber, aniDBEpisode, ...stream }))
        return true
    }

    const openEpisode = (episode: Anime_Episode, method?: ForcePlaybackMethod) => {
        if (isPending) return
        setTorrentSearchStreamEpisode(episode)
        React.startTransition(() => {
            if (page.autoSelect) {
                forcePlaybackMethodFn(method, () => autoStart(episode))
                return
            }
            if (!startFromBatch(episode, method)) {
                setSearchEpisode(episode.episodeNumber)
                forcePlaybackMethodFn(method, () => setSearchSelection(autoSelectFile ? "torrentstream-select" : "torrentstream-select-file"))
            }
            planNextEpisode(episode)
        })
    }

    return <StreamPage page={page} type="torrentstream" openEpisode={episode => openEpisode(episode)} autoStart={autoStart} bottomSection={bottomSection} />
}
