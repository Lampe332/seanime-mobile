import { type CoreRoute, useCoreMutation, useReload } from "@/api/client/core-hooks"
import type {
    DeleteLocalFiles_Variables,
    LocalFileBulkAction_Variables,
    UpdateLocalFileData_Variables,
    UpdateLocalFiles_Variables,
} from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { Anime_LocalFile } from "@/api/generated/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"

const { ANIME_COLLECTION, ANIME_ENTRIES, LIBRARY_EXPLORER, LOCALFILES } = API_ENDPOINTS

/** A change of files: says so at once, the library follows without being waited for */
function useFileMutation<R, V>(route: CoreRoute, message?: () => string) {
    const reload = useReload()
    return useCoreMutation<R, V>(route, {
        onSuccess: () => {
            if (message) toast.success(message())
            void reload(ANIME_COLLECTION.GetLibraryCollection, ANIME_ENTRIES.GetAnimeEntry, LIBRARY_EXPLORER.GetLibraryExplorerFileTree)
        },
    })
}

export function useLocalFileBulkAction() {
    return useFileMutation<Anime_LocalFile[], LocalFileBulkAction_Variables>(LOCALFILES.LocalFileBulkAction)
}

export function useUpdateLocalFiles() {
    return useFileMutation<boolean, UpdateLocalFiles_Variables>(LOCALFILES.UpdateLocalFiles)
}

export function useUpdateLocalFileData() {
    const mutation = useFileMutation<Anime_LocalFile[], UpdateLocalFileData_Variables>(
        LOCALFILES.UpdateLocalFileData,
        () => tr("File metadata updated", "Datei-Metadaten aktualisiert"),
    )

    /** The core wants the whole file: what `variables` leaves out stays as it is */
    function updateLocalFile(lf: Anime_LocalFile, variables: Partial<UpdateLocalFileData_Variables>, onSuccess?: () => void) {
        const { path, metadata, locked, ignored, mediaId } = lf
        mutation.mutate({ path, metadata, locked, ignored, mediaId, ...variables }, { onSuccess: () => onSuccess?.() })
    }

    return { ...mutation, updateLocalFile }
}

export function useDeleteLocalFiles() {
    return useFileMutation<Anime_LocalFile[], DeleteLocalFiles_Variables>(LOCALFILES.DeleteLocalFiles, () => tr("Files deleted", "Dateien gelöscht"))
}

export function useRemoveEmptyDirectories() {
    return useCoreMutation<boolean>(LOCALFILES.RemoveEmptyDirectories, {
        message: () => tr("Empty folders removed", "Leere Ordner entfernt"),
    })
}
