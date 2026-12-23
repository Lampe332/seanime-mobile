import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { MobileOffline_Snapshot } from "@/api/generated/types"
import { __onlinestream_dubbedPreferenceByMediaAtom } from "@/main/onlinestream/_lib/onlinestream.atoms"
import { onlineManager, useQueryClient } from "@tanstack/react-query"
import { useStore } from "jotai"
import React from "react"
import { savedEpisodeToPlay } from "./offline-playback"
import { usePlayOffline } from "./use-offline"

/**
 * Plays an episode from the device when it is saved (savedEpisodeToPlay) and says whether it did; otherwise the caller goes
 * on to the stream. `onlyOffline`: with a network the caller's own way stays. Everything is read at the tap, so a home tile
 * does not draw again with every step of a download (the snapshot is kept current by app-services.tsx).
 */
export function usePlaySavedEpisode() {
    const playOffline = usePlayOffline()
    const queryClient = useQueryClient()
    const store = useStore()
    return React.useCallback((mediaId: number, episode: number, { onlyOffline = false }: { onlyOffline?: boolean } = {}): boolean => {
        const online = onlineManager.isOnline()
        if (online && onlyOffline) return false
        const snapshot = queryClient.getQueryData<MobileOffline_Snapshot>([API_ENDPOINTS.MOBILE_OFFLINE.GetMobileOfflineSnapshot.key])
        const dubbed = store.get(__onlinestream_dubbedPreferenceByMediaAtom)[String(mediaId)] ?? false
        const saved = savedEpisodeToPlay(snapshot?.items ?? [], mediaId, episode, { dubbed, online })
        if (!saved) return false
        playOffline(saved)
        return true
    }, [playOffline, queryClient, store])
}
