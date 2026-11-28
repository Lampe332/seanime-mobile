import type { StremioTorrent } from "@/api/hooks/stremio.hooks"
import { PhoneSection } from "@/components/shared/phone-cards"
import { RowGroup, TextAction } from "@/components/shared/phone-kit"
import { Muted, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { useHandleStartDebridStream } from "@/main/entry/_containers/debrid-stream/_lib/handle-debrid-stream"
import { useHandleStartTorrentStream } from "@/main/entry/_containers/torrent-stream/_lib/handle-torrent-stream"
import { animeTorrentOfStremio } from "@/main/onlinestream/_lib/onlinestream-source"
import React from "react"
import { View } from "react-native"

/** The torrents an addon found for the episode: played through the debrid or torrent stream of the entry page */
export function OnlinestreamTorrents({ torrents, mediaId, episodeNumber, aniDBEpisode }: {
    torrents: StremioTorrent[]
    mediaId: number
    episodeNumber: number
    aniDBEpisode: string
}) {
    const t = useTr()
    const serverStatus = useServerStatus()
    const debridOn = !!serverStatus?.debridSettings?.enabled
    const debrid = useHandleStartDebridStream()
    const torrent = useHandleStartTorrentStream()
    const busy = debrid.isPending || torrent.isPending
    if (!torrents.length) return null

    return (
        <View className="mt-4">
            <PhoneSection title={t("Torrents", "Torrents")} count={torrents.length}>
                <RowGroup>
                    {torrents.map(item => {
                        const animeTorrent = animeTorrentOfStremio(item)
                        return (
                            <View key={`${item.infoHash}|${item.fileIndex ?? ""}`} className="w-full gap-1.5 bg-sm-surface-raised py-3 pl-4 pr-3">
                                <Text className="font-semibold leading-[20px]" numberOfLines={2}>{item.title || item.name}</Text>
                                {!!item.title && !!item.name && <Muted className="text-xs text-sm-text-subtle" numberOfLines={1}>{item.name}</Muted>}
                                <View className="flex-row flex-wrap gap-4">
                                    {debridOn && <TextAction label={t("Play with debrid", "Mit Debrid abspielen")} disabled={busy}
                                        onPress={() => debrid.handleStreamSelection({ torrent: animeTorrent, mediaId, episodeNumber, aniDBEpisode, chosenFileId: "", batchEpisodeFiles: undefined })} />}
                                    <TextAction label={t("Play as torrent", "Als Torrent abspielen")} disabled={busy}
                                        onPress={() => torrent.handleStreamSelection({ torrent: animeTorrent, mediaId, episodeNumber, aniDBEpisode, chosenFileIndex: item.fileIndex, batchEpisodeFiles: undefined })} />
                                </View>
                            </View>
                        )
                    })}
                </RowGroup>
            </PhoneSection>
        </View>
    )
}
