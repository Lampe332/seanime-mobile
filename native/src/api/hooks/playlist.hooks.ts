import { useCoreMutation, useCoreQuery } from "@/api/client/core-hooks"
import type { CreatePlaylist_Variables, DeletePlaylist_Variables, UpdatePlaylist_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { Anime_Playlist, Anime_PlaylistEpisode } from "@/api/generated/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import type { Nullish } from "@/types/common"
import { useQueryClient } from "@tanstack/react-query"

const { PLAYLIST } = API_ENDPOINTS

export function useGetPlaylists() {
    return useCoreQuery<Anime_Playlist[]>(PLAYLIST.GetPlaylists)
}

export function useGetPlaylistEpisodes(id: Nullish<number>) {
    return useCoreQuery<Anime_PlaylistEpisode[]>(PLAYLIST.GetPlaylistEpisodes, { id, enabled: !!id })
}

export function useCreatePlaylist() {
    return useCoreMutation<Anime_Playlist, CreatePlaylist_Variables>(PLAYLIST.CreatePlaylist, {
        reload: [PLAYLIST.GetPlaylists],
        message: () => tr("Playlist created", "Playlist erstellt"),
    })
}

export function useUpdatePlaylist() {
    const queryClient = useQueryClient()
    return useCoreMutation<Anime_Playlist, UpdatePlaylist_Variables>(PLAYLIST.UpdatePlaylist, {
        onSuccess: async () => {
            // fetched right away, also when no screen shows the list
            await queryClient.refetchQueries({ queryKey: [PLAYLIST.GetPlaylists.key] })
            toast.success(tr("Playlist updated", "Playlist aktualisiert"))
        },
    })
}

export function useDeletePlaylist() {
    return useCoreMutation<boolean, DeletePlaylist_Variables>(PLAYLIST.DeletePlaylist, {
        reload: [PLAYLIST.GetPlaylists],
        message: () => tr("Playlist deleted", "Playlist gelöscht"),
    })
}
