import { useWebsocketMessageListener } from "@/state/handle-websockets"
import { useQueryClient } from "@tanstack/react-query"

/** The server names queries that changed (scan, settings, playback …). */
export function useInvalidateQueriesListener() {
    const qc = useQueryClient()

    useWebsocketMessageListener<string[]>({
        type: "invalidate-queries",
        onMessage: async data => {
            await Promise.all((data ?? []).map(queryKey => qc.invalidateQueries({ queryKey: [queryKey] })))
        },
    })
}
