import { useCoreMutation, useCoreQuery } from "@/api/client/core-hooks"
import type { SaveAutoSelectProfile_Variables } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { Anime_AutoSelectProfile } from "@/api/types"
import { useQueryClient } from "@tanstack/react-query"

const { DeleteAutoSelectProfile, GetAutoSelectProfile, SaveAutoSelectProfile } = API_ENDPOINTS.TORRENT_SEARCH

/** Never saved: an empty profile with dbId 0 */
export function useGetAutoSelectProfile() {
    return useCoreQuery<Anime_AutoSelectProfile>(GetAutoSelectProfile)
}

export function useSaveAutoSelectProfile() {
    const queryClient = useQueryClient()
    return useCoreMutation<Anime_AutoSelectProfile, SaveAutoSelectProfile_Variables>(SaveAutoSelectProfile, {
        onSuccess: profile => {
            queryClient.setQueryData([GetAutoSelectProfile.key], profile)
        },
    })
}

export function useDeleteAutoSelectProfile() {
    return useCoreMutation<boolean>(DeleteAutoSelectProfile, { reload: [GetAutoSelectProfile] })
}
