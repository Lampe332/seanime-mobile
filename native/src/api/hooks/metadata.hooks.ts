import { type CoreRoute, useCoreMutation, useCoreQuery, useReload } from "@/api/client/core-hooks"
import type { DeleteMetadataParentInput, SaveMetadataParentInput } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { MetadataParent } from "@/api/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/language/app-language"

const { ANIME, ANIME_ENTRIES, METADATA } = API_ENDPOINTS

export function useMetadataParent(id: number) {
    return useCoreQuery<MetadataParent>(METADATA.GetMediaMetadataParent, { id })
}

function useParentMutation<R, V>(route: CoreRoute, message: () => string) {
    const reload = useReload()
    return useCoreMutation<R, V>(route, {
        onSuccess: async () => {
            void reload(METADATA.GetMediaMetadataParent)
            await reload(ANIME_ENTRIES.GetAnimeEntry)
            toast.success(message())
            await reload(ANIME.GetAnimeEpisodeCollection)
        },
    })
}

export function useSaveMetadataParent() {
    return useParentMutation<MetadataParent, SaveMetadataParentInput>(
        METADATA.SaveMediaMetadataParent,
        () => tr("Metadata updated", "Metadaten aktualisiert"),
    )
}

export function useDeleteMetadataParent() {
    return useParentMutation<boolean, DeleteMetadataParentInput>(
        METADATA.DeleteMediaMetadataParent,
        () => tr("Metadata removed", "Metadaten entfernt"),
    )
}
