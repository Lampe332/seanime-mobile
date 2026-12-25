import { SeaError, useServerMutation, useServerQuery } from "@/api/client/requests"
import { DeleteTorrentstreamBatchHistory_Variables, GetTorrentstreamBatchHistory_Variables, SaveTorrentstreamSettings_Variables, TorrentstreamStartStream_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { Models_TorrentstreamSettings, Nullish, Torrentstream_BatchHistoryResponse } from "@/api/generated/types"
import { useQueryClient } from "@tanstack/react-query"



export function useSaveTorrentstreamSettings() {
    const qc = useQueryClient()
    return useServerMutation<Models_TorrentstreamSettings, SaveTorrentstreamSettings_Variables>({
        endpoint: API_ENDPOINTS.TORRENTSTREAM.SaveTorrentstreamSettings.endpoint,
        method: API_ENDPOINTS.TORRENTSTREAM.SaveTorrentstreamSettings.methods[0],
        mutationKey: [API_ENDPOINTS.TORRENTSTREAM.SaveTorrentstreamSettings.key],
        onSuccess: async () => {
            await qc.invalidateQueries({ queryKey: [API_ENDPOINTS.STATUS.GetStatus.key] })
        },
    })
}

/** onError replaces the default error toast (the phone words it itself) */
export function useTorrentstreamStartStream(onError?: (error: SeaError) => void) {
    return useServerMutation<boolean, TorrentstreamStartStream_Variables>({
        endpoint: API_ENDPOINTS.TORRENTSTREAM.TorrentstreamStartStream.endpoint,
        method: API_ENDPOINTS.TORRENTSTREAM.TorrentstreamStartStream.methods[0],
        mutationKey: [API_ENDPOINTS.TORRENTSTREAM.TorrentstreamStartStream.key],
        onSuccess: async () => {
        },
        ...(onError ? { onError } : {}),
    })
}

/** 4.2.0 "Keep in library": the running stream's torrent into the torrent client, its files into `destination` */
export function useTorrentstreamKeep(onError: (error: SeaError) => void) {
    const qc = useQueryClient()
    return useServerMutation<{ hash: string, destination: string }, { destination: string }>({
        endpoint: API_ENDPOINTS.TORRENTSTREAM.TorrentstreamKeep.endpoint,
        method: API_ENDPOINTS.TORRENTSTREAM.TorrentstreamKeep.methods[0],
        mutationKey: [API_ENDPOINTS.TORRENTSTREAM.TorrentstreamKeep.key],
        onSuccess: async () => {
            await qc.invalidateQueries({ queryKey: [API_ENDPOINTS.TORRENT_CLIENT.GetActiveTorrentList.key] })
        },
        onError,
    })
}

export function useGetTorrentstreamBatchHistory(mediaId: Nullish<string | number>, enabled: boolean) {
    return useServerQuery<Torrentstream_BatchHistoryResponse, GetTorrentstreamBatchHistory_Variables>({
        endpoint: API_ENDPOINTS.TORRENTSTREAM.GetTorrentstreamBatchHistory.endpoint,
        method: API_ENDPOINTS.TORRENTSTREAM.GetTorrentstreamBatchHistory.methods[0],
        queryKey: [API_ENDPOINTS.TORRENTSTREAM.GetTorrentstreamBatchHistory.key, String(mediaId), enabled],
        data: {
            mediaId: Number(mediaId)!,
        },
        enabled: !!mediaId,
    })
}

export function useDeleteTorrentstreamBatchHistory() {
    const qc = useQueryClient()

    return useServerMutation<boolean, DeleteTorrentstreamBatchHistory_Variables>({
        endpoint: API_ENDPOINTS.TORRENTSTREAM.DeleteTorrentstreamBatchHistory.endpoint,
        method: API_ENDPOINTS.TORRENTSTREAM.DeleteTorrentstreamBatchHistory.methods[0],
        mutationKey: [API_ENDPOINTS.TORRENTSTREAM.DeleteTorrentstreamBatchHistory.key],
        onSuccess: async (_, variables) => {
            await qc.invalidateQueries({ queryKey: [API_ENDPOINTS.TORRENTSTREAM.GetTorrentstreamBatchHistory.key] })
        },
    })
}
