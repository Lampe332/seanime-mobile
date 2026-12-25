import { useCoreMutation } from "@/api/client/core-hooks"
import type { PlaybackPlayVideo_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"

export function usePlaybackPlayVideo() {
    return useCoreMutation<boolean, PlaybackPlayVideo_Variables>(API_ENDPOINTS.PLAYBACK_MANAGER.PlaybackPlayVideo)
}
