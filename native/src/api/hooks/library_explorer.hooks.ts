import { useCoreMutation, useCoreQuery } from "@/api/client/core-hooks"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { LibraryFileTree } from "@/api/types"

const { GetLibraryExplorerFileTree, RefreshLibraryExplorerFileTree } = API_ENDPOINTS.LIBRARY_EXPLORER

export function useLibraryFileTree() {
    return useCoreQuery<LibraryFileTree>(GetLibraryExplorerFileTree)
}

export function useReloadLibraryFileTree() {
    return useCoreMutation<boolean>(RefreshLibraryExplorerFileTree, { reload: [GetLibraryExplorerFileTree] })
}
