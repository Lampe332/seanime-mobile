import { useCoreMutation } from "@/api/client/core-hooks"
import type { PlaybackPlayVideo_Variables } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"

export function usePlaybackPlayVideo() {
    return useCoreMutation<boolean, PlaybackPlayVideo_Variables>(API_ENDPOINTS.PLAYBACK_MANAGER.PlaybackPlayVideo)
}
