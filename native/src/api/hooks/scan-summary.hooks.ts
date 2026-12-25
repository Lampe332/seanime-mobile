import { useServerQuery } from "@/api/client/requests"
import { API_ENDPOINTS } from "@/api/endpoints"
import { ScanSummaryItem } from "@/api/types"

export function useScanSummaries() {
    return useServerQuery<Array<ScanSummaryItem>>({
        endpoint: API_ENDPOINTS.SCAN_SUMMARY.GetScanSummaries.endpoint,
        method: API_ENDPOINTS.SCAN_SUMMARY.GetScanSummaries.methods[0],
        queryKey: [API_ENDPOINTS.SCAN_SUMMARY.GetScanSummaries.key],
        enabled: true,
    })
}

