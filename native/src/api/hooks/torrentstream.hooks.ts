import { useCoreMutation, useCoreQuery } from "@/api/client/core-hooks"
import type { SeaError } from "@/api/client/requests"
import type {
    ForgetBatchHistoryInput,
    SaveTorrentStreamSettingsInput,
    StartTorrentStreamInput,
} from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { TorrentStreamSettings, BatchHistory } from "@/api/types"
import type { Nullish } from "@/types/common"

const { STATUS, TORRENT_CLIENT, TORRENTSTREAM } = API_ENDPOINTS

export function useSaveTorrentStreamSettings() {
    return useCoreMutation<TorrentStreamSettings, SaveTorrentStreamSettingsInput>(TORRENTSTREAM.SaveTorrentstreamSettings, {
        reload: [STATUS.GetStatus],
    })
}

export function useStartTorrentStream(onError?: (error: SeaError) => void) {
    return useCoreMutation<boolean, StartTorrentStreamInput>(TORRENTSTREAM.TorrentstreamStartStream, { onError })
}

/** "Keep in library": the streamed torrent goes on as a download */
export function useKeepTorrentStream(onError: (error: SeaError) => void) {
    return useCoreMutation<{ hash: string, destination: string }, { destination: string }>(TORRENTSTREAM.TorrentstreamKeep, {
        reload: [TORRENT_CLIENT.GetActiveTorrentList],
        onError,
    })
}

export function useBatchHistory(mediaId: Nullish<string | number>, enabled: boolean) {
    return useCoreQuery<BatchHistory>(TORRENTSTREAM.GetTorrentstreamBatchHistory, {
        // `enabled` only changes the key: opening the sheet asks anew
        key: [String(mediaId), enabled],
        data: { mediaId: Number(mediaId) },
        enabled: !!mediaId,
    })
}

export function useForgetBatchHistory() {
    return useCoreMutation<boolean, ForgetBatchHistoryInput>(TORRENTSTREAM.DeleteTorrentstreamBatchHistory, {
        reload: [TORRENTSTREAM.GetTorrentstreamBatchHistory],
    })
}
