import type { SavedMediaItem } from "@/api/types"
import { useOfflineSnapshot } from "@/api/hooks/mobile-offline.hooks"
import { emptyPlayerSession, playerSessionAtom } from "@/features/native-player/logic/native-player.atoms"
import { playerMiniAtom, playerOfflineItemAtom } from "@/features/player/logic/player.atoms"
import { useSetAtom } from "jotai"
import React from "react"
import { canPlayOffline } from "./offline-playback"

/** Opens a saved episode in the app's player (full size); a server stream that was open makes room for it. */
export function usePlayOffline() {
    const setOffline = useSetAtom(playerOfflineItemAtom)
    const setMini = useSetAtom(playerMiniAtom)
    const setNativePlayer = useSetAtom(playerSessionAtom)
    return React.useCallback((item: SavedMediaItem) => {
        if (!canPlayOffline(item)) return
        setNativePlayer(emptyPlayerSession)
        setMini(false)
        setOffline(item)
    }, [setOffline, setMini, setNativePlayer])
}

/** The episodes of one anime in the offline library, by number ("On this device" on the anime page). */
export function useOfflineEpisodes(mediaId: number | undefined): SavedMediaItem[] {
    const { data } = useOfflineSnapshot()
    return React.useMemo(() => {
        if (!mediaId) return []
        return (data?.items ?? []).filter(item => item.mediaId === mediaId).sort((a, b) => (Number(a.episode) || 0) - (Number(b.episode) || 0))
    }, [data?.items, mediaId])
}
