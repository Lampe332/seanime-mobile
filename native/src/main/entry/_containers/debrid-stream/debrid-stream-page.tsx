import type { Anime_Entry, Anime_Episode } from "@/api/generated/types"
import { useGetAnimeEpisodeCollection } from "@/api/hooks/anime.hooks"
import { useDeleteTorrentstreamBatchHistory, useGetTorrentstreamBatchHistory } from "@/api/hooks/torrentstream.hooks"
import { Notice, TextAction } from "@/components/shared/phone-kit"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/app-language"
import { DEBRID_SERVICE } from "@/lib/server/settings"
import { useSetTorrentstreamAutoplayInfo } from "@/main/_features/autoplay/autoplay.atoms"
import { IN_APP_PLAYER_READY } from "@/main/_features/player/player-availability"
import { useSelectedDebridService, useServerStatus } from "@/main/_hooks/use-server-status"
import { batchStreamOf, useHandleStartDebridStream } from "@/main/entry/_containers/debrid-stream/_lib/handle-debrid-stream"
import { __torrentSearch_selectionAtom, __torrentSearch_selectionEpisodeAtom } from "@/main/entry/_containers/torrent-search/torrent-search.atoms"
import { ForgetBatchDialog, StreamControlsPhone } from "@/main/entry/_containers/torrent-stream/_components/stream-controls-phone"
import { StreamPageSkeleton } from "@/main/entry/_containers/torrent-stream/_components/stream-page-skeleton"
import { TorrentStreamEpisodeSection } from "@/main/entry/_containers/torrent-stream/_components/torrent-stream-episode-section"
import { rememberAutoSelect, startAutoSelect } from "@/main/entry/_containers/torrent-stream/_lib/auto-select-choice"
import {
    __debridStream_autoSelectChoiceAtom,
    __debridStream_autoSelectFileAtom,
    __debridStream_currentSessionAutoSelectAtom,
    useTorrentSearchSelectedStreamEpisode,
} from "@/main/entry/_containers/torrent-stream/torrent-stream.atoms"
import { type ForcePlaybackMethod, useForcePlaybackMethod } from "@/main/entry/_lib/handle-play-media"
import { useAtom, useAtomValue, useSetAtom } from "jotai"
import React from "react"
import { View } from "react-native"

/** "Pick the best torrent" on this page: opens as the setting or the user's last choice says, a flip is remembered */
function useAutoSelectSwitch(collection: { hasMappingError?: boolean } | undefined) {
    const setting = useServerStatus()?.debridSettings?.streamAutoSelect
    const [saved, setSaved] = useAtom(__debridStream_autoSelectChoiceAtom)
    const [autoSelect, setAutoSelect] = useAtom(__debridStream_currentSessionAutoSelectAtom)

    React.useLayoutEffect(() => {
        setAutoSelect(startAutoSelect({ mappingError: !!collection?.hasMappingError, setting, saved }))
    }, [collection, setting, saved, setAutoSelect])

    const flip = (value: boolean) => {
        setAutoSelect(value)
        setSaved(rememberAutoSelect(value, setting))
    }
    return [autoSelect, flip] as const
}

/** The batch the next episodes come from, until the user turns it off; a new history counts again at once */
function useRememberedBatch(mediaId: number) {
    const { data: history } = useGetTorrentstreamBatchHistory(mediaId, true)
    const [choice, setChoice] = React.useState({ history, on: !!history?.torrent?.isBatch })
    if (choice.history !== history) setChoice({ history, on: !!history?.torrent?.isBatch })
    return { batch: choice.on ? history : undefined, usesBatch: choice.on, dropBatch: () => setChoice({ history, on: false }) }
}

/** The debrid source of an anime page: the switch and the remembered batch, then the episodes to start or search for */
export function DebridStreamPage({ entry }: { entry: Anime_Entry }) {
    const t = useTr()
    const { mediaId } = entry
    const { data: episodeCollection, isLoading, isError, refetch } = useGetAnimeEpisodeCollection(mediaId)
    const [autoSelect, setAutoSelect] = useAutoSelectSwitch(episodeCollection)
    const { batch, usesBatch, dropBatch } = useRememberedBatch(mediaId)
    const { mutate: deleteHistory, isPending: forgetting } = useDeleteTorrentstreamBatchHistory()
    const [forgetOpen, setForgetOpen] = React.useState(false)

    const autoSelectFile = useAtomValue(__debridStream_autoSelectFileAtom)
    const isTorBox = useSelectedDebridService().selectedDebridService === DEBRID_SERVICE.TORBOX
    const setSearchSelection = useSetAtom(__torrentSearch_selectionAtom)
    const setSearchEpisode = useSetAtom(__torrentSearch_selectionEpisodeAtom)
    const { setTorrentSearchStreamEpisode } = useTorrentSearchSelectedStreamEpisode()
    const setAutoplayInfo = useSetTorrentstreamAutoplayInfo()
    const { forcePlaybackMethodFn } = useForcePlaybackMethod()
    const { handleStreamSelection, handleAutoSelectStream } = useHandleStartDebridStream()

    const allEpisodes = episodeCollection?.episodes

    const planNextEpisode = (episode: Anime_Episode) => {
        if (!episode.aniDBEpisode || !allEpisodes) return
        const next = allEpisodes.find(e => e.episodeNumber === episode.episodeNumber + 1)
        setAutoplayInfo(next?.aniDBEpisode
            ? { allEpisodes, entry, episodeNumber: next.episodeNumber, aniDBEpisode: next.aniDBEpisode, type: "debridstream" }
            : null)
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

    if (!entry.media) return null
    if (isLoading) return <StreamPageSkeleton />
    if (isError && !episodeCollection) {
        return (
            <View className="gap-6">
                <Notice text={t("The episodes could not be loaded.", "Die Folgen konnten nicht geladen werden.")}>
                    <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void refetch()} />
                </Notice>
            </View>
        )
    }

    // without the app's player only the taps that open the torrent sheet lead anywhere
    const canOpen = IN_APP_PLAYER_READY || (!autoSelect && !usesBatch)

    return (
        <View className="gap-6">
            <StreamControlsPhone
                autoSelect={autoSelect}
                onAutoSelect={setAutoSelect}
                batchName={batch?.torrent?.name}
                onForgetBatch={() => setForgetOpen(true)}
                forgetting={forgetting}
                mappingError={episodeCollection?.hasMappingError}
            />
            <TorrentStreamEpisodeSection
                entry={entry}
                episodeCollection={episodeCollection}
                pluginType="debridstream"
                onEpisodeClick={canOpen ? episode => openEpisode(episode) : undefined}
                onPlayNextEpisodeOnMount={episode => autoSelect ? autoStart(episode) : openEpisode(episode)}
            />
            <ForgetBatchDialog
                open={forgetOpen}
                onOpenChange={setForgetOpen}
                onDisable={dropBatch}
                onDelete={() => {
                    dropBatch()
                    deleteHistory({ mediaId })
                }}
            />
        </View>
    )
}
