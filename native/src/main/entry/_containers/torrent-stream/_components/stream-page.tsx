import type { Anime_Entry, Anime_Episode } from "@/api/types"
import { useGetAnimeEpisodeCollection } from "@/api/hooks/anime.hooks"
import { useDeleteTorrentstreamBatchHistory, useGetTorrentstreamBatchHistory } from "@/api/hooks/torrentstream.hooks"
import { Notice, TextAction } from "@/components/shared/phone-kit"
import { useTr } from "@/lib/app-language"
import { IN_APP_PLAYER_READY } from "@/main/_features/player/player-availability"
import { ForgetBatchDialog, StreamControlsPhone } from "@/main/entry/_containers/torrent-stream/_components/stream-controls-phone"
import { StreamPageSkeleton } from "@/main/entry/_containers/torrent-stream/_components/stream-page-skeleton"
import { TorrentStreamEpisodeSection } from "@/main/entry/_containers/torrent-stream/_components/torrent-stream-episode-section"
import { rememberAutoSelect, startAutoSelect } from "@/main/entry/_containers/torrent-stream/_lib/auto-select-choice"
import type { StreamPageType } from "@/main/entry/_containers/torrent-stream/_lib/stream-page"
import type {
    __torrentStream_autoSelectChoiceAtom,
    __torrentStream_currentSessionAutoSelectAtom,
} from "@/main/entry/_containers/torrent-stream/torrent-stream.atoms"
import { useAtom } from "jotai"
import React from "react"
import { View } from "react-native"

type SwitchSource = {
    setting: boolean | undefined
    choiceAtom: typeof __torrentStream_autoSelectChoiceAtom
    sessionAtom: typeof __torrentStream_currentSessionAutoSelectAtom
}

/** "Pick the best torrent" on this page: opens as the setting or the user's last choice says, a flip is remembered */
function useAutoSelectSwitch(collection: { hasMappingError?: boolean } | undefined, { setting, choiceAtom, sessionAtom }: SwitchSource) {
    const [saved, setSaved] = useAtom(choiceAtom)
    const [autoSelect, setAutoSelect] = useAtom(sessionAtom)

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

/** What the torrent and the debrid page know before a tap */
export function useStreamPage(entry: Anime_Entry, source: SwitchSource) {
    const collection = useGetAnimeEpisodeCollection(entry.mediaId)
    const [autoSelect, setAutoSelect] = useAutoSelectSwitch(collection.data, source)
    return { entry, collection, autoSelect, setAutoSelect, ...useRememberedBatch(entry.mediaId) }
}

/** The page both stream sources show: the switch and the remembered batch, then the episodes to start or search for */
export function StreamPage({ page, type, openEpisode, autoStart, bottomSection }: {
    page: ReturnType<typeof useStreamPage>
    type: StreamPageType
    openEpisode: (episode: Anime_Episode) => void
    autoStart: (episode: Anime_Episode) => void
    bottomSection?: React.ReactNode
}) {
    const t = useTr()
    const { entry, collection, autoSelect, setAutoSelect, batch, usesBatch, dropBatch } = page
    const { mutate: deleteHistory, isPending: forgetting } = useDeleteTorrentstreamBatchHistory()
    const [forgetOpen, setForgetOpen] = React.useState(false)

    if (!entry.media) return null
    if (collection.isLoading) return <StreamPageSkeleton />
    if (collection.isError && !collection.data) {
        return (
            <View className="gap-6">
                <Notice text={t("The episodes could not be loaded.", "Die Folgen konnten nicht geladen werden.")}>
                    <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void collection.refetch()} />
                </Notice>
                {bottomSection}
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
                mappingError={collection.data?.hasMappingError}
            />
            <TorrentStreamEpisodeSection
                entry={entry}
                episodeCollection={collection.data}
                bottomSection={bottomSection}
                pluginType={type}
                onEpisodeClick={canOpen ? openEpisode : undefined}
                onPlayNextEpisodeOnMount={autoSelect ? autoStart : openEpisode}
            />
            <ForgetBatchDialog
                open={forgetOpen}
                onOpenChange={setForgetOpen}
                onDisable={dropBatch}
                onDelete={() => {
                    dropBatch()
                    deleteHistory({ mediaId: entry.mediaId })
                }}
            />
        </View>
    )
}
