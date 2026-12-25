import type { AnimeEntry, AnimeEpisode } from "@/api/types"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/app-language"
import { logger } from "@/lib/helpers/debug"
import { useAutoPlaySelectedTorrent, useSetTorrentstreamAutoplayInfo } from "@/main/_features/autoplay/autoplay.atoms"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { torrentSearchSelectionAtom, torrentSearchSelectionEpisodeAtom } from "@/main/entry/_containers/torrent-search/torrent-search.atoms"
import { StreamPage, useStreamPage } from "@/main/entry/_containers/torrent-stream/_components/stream-page"
import { useHandleStartTorrentStream } from "@/main/entry/_containers/torrent-stream/_lib/handle-torrent-stream"
import { nextStreamEpisode, torrentBatchStreamOf } from "@/main/entry/_containers/torrent-stream/_lib/stream-page"
import {
    torrentStreamAutoSelectChoiceAtom,
    torrentStreamAutoSelectFileAtom,
    torrentStreamCurrentSessionAutoSelectAtom,
    useTorrentSearchSelectedStreamEpisode,
} from "@/main/entry/_containers/torrent-stream/torrent-stream.atoms"
import { type ForcePlaybackMethod, useForcePlaybackMethod } from "@/main/entry/_lib/handle-play-media"
import { useAtomValue, useSetAtom } from "jotai"
import React from "react"

const log = logger("TORRENTSTREAM")

/** The torrent source of an anime page: a tap starts right away or opens the torrent sheet */
export function TorrentStreamPage({ entry, bottomSection }: { entry: AnimeEntry, bottomSection?: React.ReactNode }) {
    const t = useTr()
    const { mediaId } = entry
    const page = useStreamPage(entry, {
        setting: useServerStatus()?.torrentstreamSettings?.autoSelect,
        choiceAtom: torrentStreamAutoSelectChoiceAtom,
        sessionAtom: torrentStreamCurrentSessionAutoSelectAtom,
    })
    const allEpisodes = page.collection.data?.episodes

    const autoSelectFile = useAtomValue(torrentStreamAutoSelectFileAtom)
    const setSearchSelection = useSetAtom(torrentSearchSelectionAtom)
    const setSearchEpisode = useSetAtom(torrentSearchSelectionEpisodeAtom)
    const { setTorrentSearchStreamEpisode } = useTorrentSearchSelectedStreamEpisode()
    const setAutoplayInfo = useSetTorrentstreamAutoplayInfo()
    const { setAutoPlayTorrent } = useAutoPlaySelectedTorrent()
    const { forcePlaybackMethodFn } = useForcePlaybackMethod()
    const { handleStreamSelection, handleAutoSelectStream, isPending } = useHandleStartTorrentStream()

    const planNextEpisode = (episode: AnimeEpisode) => {
        const next = nextStreamEpisode({ episode, allEpisodes, entry, type: "torrentstream" })
        if (next === undefined) return
        log.info("Auto select, Next episode", next?.episodeNumber)
        setAutoplayInfo(next)
    }

    const autoStart = (episode: AnimeEpisode) => {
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
    const startFromBatch = ({ episodeNumber, aniDBEpisode }: AnimeEpisode, method?: ForcePlaybackMethod) => {
        const { batch } = page
        if (!batch?.torrent || !aniDBEpisode) return false
        setAutoPlayTorrent(batch.torrent, entry, batch.batchEpisodeFiles)
        const stream = torrentBatchStreamOf({ batch, episodeNumber, aniDBEpisode, autoSelectFile })
        if (!stream) return false
        forcePlaybackMethodFn(method, () => handleStreamSelection({ mediaId, episodeNumber, aniDBEpisode, ...stream }))
        return true
    }

    const openEpisode = (episode: AnimeEpisode, method?: ForcePlaybackMethod) => {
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
