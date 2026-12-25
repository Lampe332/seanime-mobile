import { useCoreMutation, useCoreQuery } from "@/api/client/core-hooks"
import type { SeaError } from "@/api/client/requests"
import type {
    DeleteTorrentstreamBatchHistory_Variables,
    SaveTorrentstreamSettings_Variables,
    TorrentstreamStartStream_Variables,
} from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { Models_TorrentstreamSettings, Torrentstream_BatchHistoryResponse } from "@/api/generated/types"
import type { Nullish } from "@/types/common"

const { STATUS, TORRENT_CLIENT, TORRENTSTREAM } = API_ENDPOINTS

export function useSaveTorrentstreamSettings() {
    return useCoreMutation<Models_TorrentstreamSettings, SaveTorrentstreamSettings_Variables>(TORRENTSTREAM.SaveTorrentstreamSettings, {
        reload: [STATUS.GetStatus],
    })
}

export function useTorrentstreamStartStream(onError?: (error: SeaError) => void) {
    return useCoreMutation<boolean, TorrentstreamStartStream_Variables>(TORRENTSTREAM.TorrentstreamStartStream, { onError })
}

/** "Keep in library": the streamed torrent goes on as a download */
export function useTorrentstreamKeep(onError: (error: SeaError) => void) {
    return useCoreMutation<{ hash: string, destination: string }, { destination: string }>(TORRENTSTREAM.TorrentstreamKeep, {
        reload: [TORRENT_CLIENT.GetActiveTorrentList],
        onError,
    })
}

export function useGetTorrentstreamBatchHistory(mediaId: Nullish<string | number>, enabled: boolean) {
    return useCoreQuery<Torrentstream_BatchHistoryResponse>(TORRENTSTREAM.GetTorrentstreamBatchHistory, {
        // `enabled` only changes the key: opening the sheet asks anew
        key: [String(mediaId), enabled],
        data: { mediaId: Number(mediaId) },
        enabled: !!mediaId,
    })
}

export function useDeleteTorrentstreamBatchHistory() {
    return useCoreMutation<boolean, DeleteTorrentstreamBatchHistory_Variables>(TORRENTSTREAM.DeleteTorrentstreamBatchHistory, {
        reload: [TORRENTSTREAM.GetTorrentstreamBatchHistory],
    })
}
