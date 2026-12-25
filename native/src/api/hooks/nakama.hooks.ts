import { useCoreMutation, useCoreQuery } from "@/api/client/core-hooks"
import type { SeaError } from "@/api/client/requests"
import type { CreateWatchPartyInput, JoinWatchPartyInput, PlaySharedVideoInput } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { NakamaAnswer } from "@/api/types"
import { onlyWithServer } from "@/lib/server/without-server"

const { NAKAMA } = API_ENDPOINTS

export function useReconnectToHost() {
    return useCoreMutation<NakamaAnswer, {}>(NAKAMA.NakamaReconnectToHost)
}

export function useDropStaleConnections() {
    return useCoreMutation<NakamaAnswer, {}>(NAKAMA.NakamaRemoveStaleConnections)
}

export function usePlaySharedVideo(onError?: (error: SeaError) => void) {
    return useCoreMutation<boolean, PlaySharedVideoInput>(NAKAMA.NakamaPlayVideo, { onError })
}

export function useCreateWatchParty() {
    return useCoreMutation<any, CreateWatchPartyInput>(NAKAMA.NakamaCreateWatchParty)
}

export function useJoinWatchParty() {
    return useCoreMutation<NakamaAnswer, JoinWatchPartyInput>(NAKAMA.NakamaJoinWatchParty)
}

export function useLeaveWatchParty() {
    return useCoreMutation<NakamaAnswer>(NAKAMA.NakamaLeaveWatchParty)
}

export function useCreateNakamaRoom() {
    return useCoreMutation<boolean>(NAKAMA.NakamaCreateAndJoinRoom)
}

export function useLeaveNakamaRoom() {
    return useCoreMutation<boolean>(NAKAMA.NakamaDisconnectFromRoom)
}

export function useRoomsAvailable() {
    return useCoreQuery<boolean>(NAKAMA.NakamaRoomsAvailable, { enabled: onlyWithServer() })
}
