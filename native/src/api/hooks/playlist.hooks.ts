import { useCoreMutation, useCoreQuery } from "@/api/client/core-hooks"
import type { CreatePlaylistInput, DeletePlaylistInput, SavePlaylistInput } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { AnimePlaylist, PlaylistEpisode } from "@/api/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/language/app-language"
import type { Nullish } from "@/types/common"
import { useQueryClient } from "@tanstack/react-query"

const { PLAYLIST } = API_ENDPOINTS

export function usePlaylists() {
    return useCoreQuery<AnimePlaylist[]>(PLAYLIST.GetPlaylists)
}

export function usePlaylistEpisodes(id: Nullish<number>) {
    return useCoreQuery<PlaylistEpisode[]>(PLAYLIST.GetPlaylistEpisodes, { id, enabled: !!id })
}

export function useCreatePlaylist() {
    return useCoreMutation<AnimePlaylist, CreatePlaylistInput>(PLAYLIST.CreatePlaylist, {
        reload: [PLAYLIST.GetPlaylists],
        message: () => tr("Playlist created", "Playlist erstellt"),
    })
}

export function useSavePlaylist() {
    const queryClient = useQueryClient()
    return useCoreMutation<AnimePlaylist, SavePlaylistInput>(PLAYLIST.UpdatePlaylist, {
        onSuccess: async () => {
            // fetched right away, also when no screen shows the list
            await queryClient.refetchQueries({ queryKey: [PLAYLIST.GetPlaylists.key] })
            toast.success(tr("Playlist updated", "Playlist aktualisiert"))
        },
    })
}

export function useDeletePlaylist() {
    return useCoreMutation<boolean, DeletePlaylistInput>(PLAYLIST.DeletePlaylist, {
        reload: [PLAYLIST.GetPlaylists],
        message: () => tr("Playlist deleted", "Playlist gelöscht"),
    })
}
