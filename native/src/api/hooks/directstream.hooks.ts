import { useCoreMutation } from "@/api/client/core-hooks"
import type { PlayLocalFileInput } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"

export function usePlayLocalFile() {
    return useCoreMutation<null, PlayLocalFileInput>(API_ENDPOINTS.DIRECTSTREAM.DirectstreamPlayLocalFile)
}
