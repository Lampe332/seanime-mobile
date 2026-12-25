import { useCoreMutation, useCoreQuery } from "@/api/client/core-hooks"
import type { SeaError } from "@/api/client/requests"
import type { NakamaCreateWatchParty_Variables, NakamaJoinWatchParty_Variables, NakamaPlayVideo_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { Nakama_MessageResponse } from "@/api/generated/types"
import { onlyWithServer } from "@/lib/server/without-server"

const { NAKAMA } = API_ENDPOINTS

export function useNakamaReconnectToHost() {
    return useCoreMutation<Nakama_MessageResponse, {}>(NAKAMA.NakamaReconnectToHost)
}

export function useNakamaRemoveStaleConnections() {
    return useCoreMutation<Nakama_MessageResponse, {}>(NAKAMA.NakamaRemoveStaleConnections)
}

export function useNakamaPlayVideo(onError?: (error: SeaError) => void) {
    return useCoreMutation<boolean, NakamaPlayVideo_Variables>(NAKAMA.NakamaPlayVideo, { onError })
}

export function useNakamaCreateWatchParty() {
    return useCoreMutation<any, NakamaCreateWatchParty_Variables>(NAKAMA.NakamaCreateWatchParty)
}

export function useNakamaJoinWatchParty() {
    return useCoreMutation<Nakama_MessageResponse, NakamaJoinWatchParty_Variables>(NAKAMA.NakamaJoinWatchParty)
}

export function useNakamaLeaveWatchParty() {
    return useCoreMutation<Nakama_MessageResponse>(NAKAMA.NakamaLeaveWatchParty)
}

export function useNakamaCreateAndJoinRoom() {
    return useCoreMutation<boolean>(NAKAMA.NakamaCreateAndJoinRoom)
}

export function useNakamaDisconnectFromRoom() {
    return useCoreMutation<boolean>(NAKAMA.NakamaDisconnectFromRoom)
}

export function useNakamaRoomsAvailable() {
    return useCoreQuery<boolean>(NAKAMA.NakamaRoomsAvailable, { enabled: onlyWithServer() })
}
