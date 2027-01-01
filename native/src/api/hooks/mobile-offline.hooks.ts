import { buildSeaQuery, useServerMutation, useServerQuery } from "@/api/client/requests"
import {
    OfflineActionInput,
    OfflineBatchInput,
    OfflineDownloadInput,
    OfflinePreviewInput,
    MobileOfflineNetworkInput,
    SaveOfflinePositionInput,
    SaveOfflineSettingsInput,
} from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import { OfflinePreview, SavedMediaItem, SavedMediaOverview } from "@/api/types"
import { MOBILE_OFFLINE_EVENT, networkReport } from "@/api/hooks/mobile-offline.helpers"
import { serverAuthTokenAtom } from "@/state/server-status.atoms"
import { useWebsocketMessageListener } from "@/state/handle-websockets"
import { websocketConnectedAtom } from "@/shell/websocket-provider"
import NetInfo from "@react-native-community/netinfo"
import { useQueryClient } from "@tanstack/react-query"
import { useAtomValue } from "jotai"
import { useEffect } from "react"

// Episode downloads run in the Go server (backend/internal/mobileoffline): queue, files, artwork, "Wi-Fi only".
// The app only shows them and reports the network.

const snapshotKey = [API_ENDPOINTS.MOBILE_OFFLINE.GetMobileOfflineSnapshot.key]

export function useOfflineSnapshot() {
    return useServerQuery<SavedMediaOverview>({
        endpoint: API_ENDPOINTS.MOBILE_OFFLINE.GetMobileOfflineSnapshot.endpoint,
        method: API_ENDPOINTS.MOBILE_OFFLINE.GetMobileOfflineSnapshot.methods[0],
        queryKey: snapshotKey,
        enabled: true,
    })
}

/** Keeps the snapshot query current from the server's "mobile-offline-updated" events. */
export function useLiveOfflineSnapshot() {
    const queryClient = useQueryClient()
    useWebsocketMessageListener<SavedMediaOverview>({
        type: MOBILE_OFFLINE_EVENT,
        onMessage: snapshot => queryClient.setQueryData(snapshotKey, snapshot),
    })
}

function useInvalidateSnapshot() {
    const queryClient = useQueryClient()
    return () => queryClient.invalidateQueries({ queryKey: snapshotKey })
}

const PREVIEW_KEPT_MS = 5 * 60_000

/**
 * What an episode would be saved as, before it is queued; null asks for nothing. A failure stays silent: the download
 * works without it. While another quality of the same episode is looked up, the last answer stays as a placeholder.
 */
export function useOfflinePreview(input: OfflinePreviewInput | null) {
    const { key, endpoint, methods } = API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflinePreview
    return useServerQuery<OfflinePreview, OfflinePreviewInput>({
        endpoint,
        method: methods[0],
        data: input ?? undefined,
        queryKey: [key, input],
        enabled: input !== null,
        muteError: true,
        staleTime: PREVIEW_KEPT_MS,
        gcTime: PREVIEW_KEPT_MS,
        // 504: the sources took too long, the core keeps them once they are there
        retry: (count, error) => count < 2 && error.response?.status === 504,
        retryDelay: 1500,
        placeholderData: (last, query) => {
            const before = query?.queryKey[1] as OfflinePreviewInput | null | undefined
            return before && input && JSON.stringify({ ...before, quality: "" }) === JSON.stringify({ ...input, quality: "" }) ? last : undefined
        },
    })
}

/** Queues episodes (one, a season, the missing ones); returns how many were added. */
export function useOfflineBatch() {
    const invalidate = useInvalidateSnapshot()
    return useServerMutation<number, OfflineBatchInput>({
        endpoint: API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflineBatch.endpoint,
        method: API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflineBatch.methods[0],
        mutationKey: [API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflineBatch.key],
        onSuccess: invalidate,
    })
}

/** Saves the episode the player has open (its provider URL, never one with the app's token). */
export function useOfflineDownload() {
    const invalidate = useInvalidateSnapshot()
    return useServerMutation<SavedMediaItem, OfflineDownloadInput>({
        endpoint: API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflineDownload.endpoint,
        method: API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflineDownload.methods[0],
        mutationKey: [API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflineDownload.key],
        onSuccess: invalidate,
    })
}

/** action: pause, resume, retry, remove. */
export function useOfflineAction() {
    const invalidate = useInvalidateSnapshot()
    return useServerMutation<boolean, OfflineActionInput>({
        endpoint: API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflineAction.endpoint,
        method: API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflineAction.methods[0],
        mutationKey: [API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflineAction.key],
        onSuccess: invalidate,
    })
}

export function useSaveOfflineSettings() {
    const invalidate = useInvalidateSnapshot()
    return useServerMutation<boolean, SaveOfflineSettingsInput>({
        endpoint: API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflineSettings.endpoint,
        method: API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflineSettings.methods[0],
        mutationKey: [API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflineSettings.key],
        onSuccess: invalidate,
    })
}

export function useSaveOfflinePosition() {
    return useServerMutation<boolean, SaveOfflinePositionInput>({
        endpoint: API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflinePosition.endpoint,
        method: API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflinePosition.methods[0],
        mutationKey: [API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflinePosition.key],
    })
}

/**
 * Reports the connection to the server whenever it changes, so "Wi-Fi only" stops downloads on mobile data. Mount once
 * at the app root (the server cannot see Android's network state itself).
 */
export function useReportNetworkToServer() {
    const password = useAtomValue(serverAuthTokenAtom)
    // A restarted server knows no network until it is told again ("Wi-Fi only" waits until then); the socket connects
    // once the server is up, and NetInfo hands a new listener the current state right away.
    const connected = useAtomValue(websocketConnectedAtom)
    useEffect(() => {
        if (!connected) return
        return NetInfo.addEventListener(state => {
            void buildSeaQuery<boolean, MobileOfflineNetworkInput>({
                endpoint: API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflineNetwork.endpoint,
                method: API_ENDPOINTS.MOBILE_OFFLINE.MobileOfflineNetwork.methods[0],
                data: networkReport(state),
                password,
            }).catch(() => undefined)
        })
    }, [password, connected])
}
