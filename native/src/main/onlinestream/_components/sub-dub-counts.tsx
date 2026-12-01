import { useListOnlinestreamProviderExtensions } from "@/api/hooks/extensions.hooks"
import { useGetOnlineStreamEpisodeList } from "@/api/hooks/onlinestream.hooks"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { providerForMedia } from "@/main/onlinestream/_lib/onlinestream-provider-choice"
import {
    __onlinestream_providerByMediaAtom,
    __onlinestream_selectedProviderAtom,
    __onlinestream_subDubCountsAtom,
} from "@/main/onlinestream/_lib/onlinestream.atoms"
import { useAtomValue, useSetAtom } from "jotai"
import React from "react"
import { View } from "react-native"

/** One count chip ("SUB 12"): the kind in its colour, the number after it */
function CountChip({ kind, count, color }: { kind: string, count: number, color: string }) {
    return <View className="flex-row items-center gap-1.5 rounded-full px-3 py-1" style={{ backgroundColor: color }}>
        <Text className="text-[12px] font-bold tracking-[0.6px] text-white">{kind}</Text>
        <Text className="text-[13px] font-semibold text-white" style={{ fontVariant: ["tabular-nums"] }}>{count}</Text>
    </View>
}

/**
 * The episodes this anime has with subtitles and dubbed, at the online provider chosen for it (else the one picked last):
 * the sub list is the episode list the page loads anyway; the dub list only where the provider offers dubs. A provider
 * that fails or lists nothing shows no chip. The counts are kept for the cards (4.5.1).
 */
export function SubDubCounts({ mediaId }: { mediaId: number }) {
    const t = useTr()
    const { data: providers } = useListOnlinestreamProviderExtensions()
    const byMedia = useAtomValue(__onlinestream_providerByMediaAtom)
    const preferred = useAtomValue(__onlinestream_selectedProviderAtom)
    const installed = React.useMemo(() => (providers ?? []).map(p => p.id), [providers])
    const provider = providers?.length ? providerForMedia(byMedia, mediaId, preferred, installed) : null
    const info = providers?.find(p => p.id === provider)
    const { data: sub } = useGetOnlineStreamEpisodeList(provider ? mediaId : null, provider, false)
    const { data: dub } = useGetOnlineStreamEpisodeList(provider && info?.supportsDub ? mediaId : null, provider, true)
    const subCount = sub?.episodes?.length ?? 0
    const dubCount = info?.supportsDub ? dub?.episodes?.length ?? null : null

    const setCounts = useSetAtom(__onlinestream_subDubCountsAtom)
    React.useEffect(() => {
        if (!provider || !subCount) return
        setCounts(old => {
            const now = old[String(mediaId)]
            if (now && now.provider === provider && now.sub === subCount && now.dub === dubCount) return old
            return { ...old, [String(mediaId)]: { provider, sub: subCount, dub: dubCount } }
        })
    }, [mediaId, provider, subCount, dubCount, setCounts])

    if (!subCount && !dubCount) return null
    return <View accessibilityLabel={[subCount ? t(`${subCount} episodes with subtitles`, `${subCount} Folgen mit Untertiteln`) : "",
        dubCount ? t(`${dubCount} dubbed episodes`, `${dubCount} Folgen auf Dub`) : ""].filter(Boolean).join(", ")}
        className="mt-2 flex-row flex-wrap items-center gap-2">
        {!!subCount && <CountChip kind="SUB" count={subCount} color="#4f6bed" />}
        {!!dubCount && <CountChip kind="DUB" count={dubCount} color="#8b55e0" />}
        {!!info?.name && <Text numberOfLines={1} className="text-xs text-sm-text-subtle">{info.name}</Text>}
    </View>
}
