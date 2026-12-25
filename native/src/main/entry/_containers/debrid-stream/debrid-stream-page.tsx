import type { Anime_Entry, Anime_Episode } from "@/api/types"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/app-language"
import { DEBRID_SERVICE } from "@/lib/server/settings"
import { useSetTorrentstreamAutoplayInfo } from "@/main/_features/autoplay/autoplay.atoms"
import { useSelectedDebridService, useServerStatus } from "@/main/_hooks/use-server-status"
import { batchStreamOf, useHandleStartDebridStream } from "@/main/entry/_containers/debrid-stream/_lib/handle-debrid-stream"
import { __torrentSearch_selectionAtom, __torrentSearch_selectionEpisodeAtom } from "@/main/entry/_containers/torrent-search/torrent-search.atoms"
import { StreamPage, useStreamPage } from "@/main/entry/_containers/torrent-stream/_components/stream-page"
import { nextStreamEpisode } from "@/main/entry/_containers/torrent-stream/_lib/stream-page"
import {
    __debridStream_autoSelectChoiceAtom,
    __debridStream_autoSelectFileAtom,
    __debridStream_currentSessionAutoSelectAtom,
    useTorrentSearchSelectedStreamEpisode,
} from "@/main/entry/_containers/torrent-stream/torrent-stream.atoms"
import { type ForcePlaybackMethod, useForcePlaybackMethod } from "@/main/entry/_lib/handle-play-media"
import { useAtomValue, useSetAtom } from "jotai"

/** The debrid source of an anime page: the switch and the remembered batch, then the episodes to start or search for */
export function DebridStreamPage({ entry }: { entry: Anime_Entry }) {
    const t = useTr()
    const { mediaId } = entry
    const page = useStreamPage(entry, {
        setting: useServerStatus()?.debridSettings?.streamAutoSelect,
        choiceAtom: __debridStream_autoSelectChoiceAtom,
        sessionAtom: __debridStream_currentSessionAutoSelectAtom,
    })
    const { autoSelect, batch } = page
    const allEpisodes = page.collection.data?.episodes

    const autoSelectFile = useAtomValue(__debridStream_autoSelectFileAtom)
    const isTorBox = useSelectedDebridService().selectedDebridService === DEBRID_SERVICE.TORBOX
    const setSearchSelection = useSetAtom(__torrentSearch_selectionAtom)
    const setSearchEpisode = useSetAtom(__torrentSearch_selectionEpisodeAtom)
    const { setTorrentSearchStreamEpisode } = useTorrentSearchSelectedStreamEpisode()
    const setAutoplayInfo = useSetTorrentstreamAutoplayInfo()
    const { forcePlaybackMethodFn } = useForcePlaybackMethod()
    const { handleStreamSelection, handleAutoSelectStream } = useHandleStartDebridStream()

    const planNextEpisode = (episode: Anime_Episode) => {
        const next = nextStreamEpisode({ episode, allEpisodes, entry, type: "debridstream" })
        if (next !== undefined) setAutoplayInfo(next)
    }

    const autoStart = (episode: Anime_Episode) => {
        if (!episode.aniDBEpisode || !allEpisodes) return
        handleAutoSelectStream({ mediaId, episodeNumber: episode.episodeNumber, aniDBEpisode: episode.aniDBEpisode })
        planNextEpisode(episode)
    }

    const openEpisode = (episode: Anime_Episode, method?: ForcePlaybackMethod) => {
        const { episodeNumber, aniDBEpisode } = episode
        if (!aniDBEpisode) {
            toast.error(t("This episode can't be streamed", "Diese Folge lässt sich nicht streamen"))
            return
        }
        setTorrentSearchStreamEpisode(episode)
        if (autoSelect) {
            forcePlaybackMethodFn(method, () => autoStart(episode))
            return
        }

        const stream = batchStreamOf({ batch, episodeNumber, aniDBEpisode, autoSelectFile, isTorBox })
        if (stream) {
            forcePlaybackMethodFn(method, () => handleStreamSelection({ mediaId, episodeNumber, aniDBEpisode, ...stream }))
        }
        else {
            setSearchEpisode(episodeNumber)
            forcePlaybackMethodFn(method, () => setSearchSelection(autoSelectFile ? "debridstream-select" : "debridstream-select-file"))
        }
        // files of TorBox can only follow on when the core picks them
        if (!isTorBox || (!stream && autoSelectFile)) planNextEpisode(episode)
    }

    return <StreamPage page={page} type="debridstream" openEpisode={episode => openEpisode(episode)} autoStart={autoStart} />
}
