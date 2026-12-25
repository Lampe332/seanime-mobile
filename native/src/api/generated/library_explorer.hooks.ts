import { useCoreMutation, useCoreQuery } from "@/api/client/core-hooks"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { LibraryExplorer_FileTreeJSON } from "@/api/generated/types"

const { GetLibraryExplorerFileTree, RefreshLibraryExplorerFileTree } = API_ENDPOINTS.LIBRARY_EXPLORER

export function useGetLibraryExplorerFileTree() {
    return useCoreQuery<LibraryExplorer_FileTreeJSON>(GetLibraryExplorerFileTree)
}

export function useRefreshLibraryExplorerFileTree() {
    return useCoreMutation<boolean>(RefreshLibraryExplorerFileTree, { reload: [GetLibraryExplorerFileTree] })
}
