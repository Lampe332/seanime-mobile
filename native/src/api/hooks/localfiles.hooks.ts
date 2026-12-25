import { type CoreRoute, useCoreMutation, useReload } from "@/api/client/core-hooks"
import type {
    DeleteLocalFilesInput,
    LocalFilesActionInput,
    EditLocalFileInput,
    EditLocalFilesInput,
} from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { LocalFile } from "@/api/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/language/app-language"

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

export function useLocalFilesAction() {
    return useFileMutation<LocalFile[], LocalFilesActionInput>(LOCALFILES.LocalFileBulkAction)
}

export function useEditLocalFiles() {
    return useFileMutation<boolean, EditLocalFilesInput>(LOCALFILES.UpdateLocalFiles)
}

export function useEditLocalFile() {
    const mutation = useFileMutation<LocalFile[], EditLocalFileInput>(
        LOCALFILES.UpdateLocalFileData,
        () => tr("File metadata updated", "Datei-Metadaten aktualisiert"),
    )

    /** The core wants the whole file: what `variables` leaves out stays as it is */
    function updateLocalFile(lf: LocalFile, variables: Partial<EditLocalFileInput>, onSuccess?: () => void) {
        const { path, metadata, locked, ignored, mediaId } = lf
        mutation.mutate({ path, metadata, locked, ignored, mediaId, ...variables }, { onSuccess: () => onSuccess?.() })
    }

    return { ...mutation, updateLocalFile }
}

export function useDeleteLocalFiles() {
    return useFileMutation<LocalFile[], DeleteLocalFilesInput>(LOCALFILES.DeleteLocalFiles, () => tr("Files deleted", "Dateien gelöscht"))
}

export function useRemoveEmptyDirectories() {
    return useCoreMutation<boolean>(LOCALFILES.RemoveEmptyDirectories, {
        message: () => tr("Empty folders removed", "Leere Ordner entfernt"),
    })
}
