import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { colors } from "@/lib/theme/tokens"
import { __torrentSearch_selectionAtom, __torrentSearch_selectionEpisodeAtom } from "@/main/entry/_containers/torrent-search/torrent-search.atoms"
import { __torrentStream_autoSelectFileAtom, useTorrentSearchSelectedStreamEpisode } from "@/main/entry/_containers/torrent-stream/torrent-stream.atoms"
import { useAtomValue, useSetAtom } from "jotai"
import React from "react"
import { ActivityIndicator, View } from "react-native"
import { player_torrentStateAtom } from "./player.atoms"
import { streamStateLines } from "./torrent-stream-state"

/** White text on the picture: a soft dark shadow keeps it readable on a bright scene (PL2) */
export const PICTURE_TEXT_SHADOW = { textShadowColor: colors.smScrim, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 }

/** The spinner on a dark disc, like the play button's (no blur) */
export function LoadingDisc() {
    return (
        <View className="items-center justify-center rounded-full bg-black/40" style={{ width: 60, height: 60 }}>
            <ActivityIndicator color="#fff" size="large" />
        </View>
    )
}

/**
 * The player's loading state: the spinner in the play button's place, under it (`below` dp from the middle) the core's step
 * text, for a torrent stream its stage and numbers (torrent-stream-state.ts), else "Loading stream". Mid-stream
 * (`midStream`, the buffer ran empty) at most one small line.
 * Re-reads the clock every second so a state that stopped coming is dropped.
 */
export function PlayerLoading({ loadingState, torrent, midStream, below }: { loadingState: string | null, torrent: boolean, midStream: boolean, below: number }) {
    const t = useTr()
    const heard = useAtomValue(player_torrentStateAtom)
    const [now, setNow] = React.useState(() => Date.now())
    React.useEffect(() => {
        if (!torrent) return
        const timer = setInterval(() => setNow(Date.now()), 1000)
        return () => clearInterval(timer)
    }, [torrent])
    // the clock of the last render or the state's own arrival, whichever is later (a fresh state renders at once)
    const lines = torrent ? streamStateLines(heard, Math.max(now, heard?.at ?? 0), midStream, t) : null

    return (
        <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
            <LoadingDisc />
            <View className="absolute left-0 right-0 items-center gap-1 px-8" style={{ top: "50%", marginTop: below }}>
                {lines && midStream ? (
                    <Text className="text-center text-[13px] text-white/70" style={{ fontVariant: ["tabular-nums"], ...PICTURE_TEXT_SHADOW }}>
                        {`${lines.stage} · ${lines.detail}`}
                    </Text>
                ) : lines ? <>
                    <Text className="text-center text-[15px] text-white/80" style={PICTURE_TEXT_SHADOW}>{lines.stage}</Text>
                    <Text className="text-center text-[13px] text-white/60" style={{ fontVariant: ["tabular-nums"], ...PICTURE_TEXT_SHADOW }}>{lines.detail}</Text>
                </> : loadingState || !midStream ? (
                    <Text className="text-center text-[15px] text-white/80" style={PICTURE_TEXT_SHADOW}>{loadingState || t("Loading stream", "Stream wird geladen")}</Text>
                ) : null}
            </View>
        </View>
    )
}

/**
 * "Pick another torrent" after a torrent nobody shares: the torrent sheet of the episode opens again (the anime page under
 * the player has it, torrent-search-phone.tsx). Null when the episode is not known.
 */
export function usePickAnotherTorrent(): ((close: () => void) => void) | null {
    const { torrentSearchStreamEpisode: episode } = useTorrentSearchSelectedStreamEpisode()
    const autoFile = useAtomValue(__torrentStream_autoSelectFileAtom)
    const setSelection = useSetAtom(__torrentSearch_selectionAtom)
    const setSelectionEpisode = useSetAtom(__torrentSearch_selectionEpisodeAtom)
    if (!episode) return null
    return close => {
        close()
        setSelectionEpisode(episode.episodeNumber)
        setSelection(autoFile ? "torrentstream-select" : "torrentstream-select-file")
    }
}
