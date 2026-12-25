import { useServerMutation } from "@/api/client/requests"
import { PlaybackPlayVideo_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"





export function usePlaybackPlayVideo() {
    return useServerMutation<boolean, PlaybackPlayVideo_Variables>({
        endpoint: API_ENDPOINTS.PLAYBACK_MANAGER.PlaybackPlayVideo.endpoint,
        method: API_ENDPOINTS.PLAYBACK_MANAGER.PlaybackPlayVideo.methods[0],
        mutationKey: [API_ENDPOINTS.PLAYBACK_MANAGER.PlaybackPlayVideo.key],
        onSuccess: async () => {

        },
    })
}
