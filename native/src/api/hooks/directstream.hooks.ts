import { useCoreMutation } from "@/api/client/core-hooks"
import type { DirectstreamPlayLocalFile_Variables } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"

export function useDirectstreamPlayLocalFile() {
    return useCoreMutation<null, DirectstreamPlayLocalFile_Variables>(API_ENDPOINTS.DIRECTSTREAM.DirectstreamPlayLocalFile)
}
