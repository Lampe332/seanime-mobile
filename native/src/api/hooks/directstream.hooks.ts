import { useCoreMutation } from "@/api/client/core-hooks"
import type { DirectstreamPlayLocalFile_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"

export function useDirectstreamPlayLocalFile() {
    return useCoreMutation<null, DirectstreamPlayLocalFile_Variables>(API_ENDPOINTS.DIRECTSTREAM.DirectstreamPlayLocalFile)
}
