import { useWebsocketMessageListener } from "@/main/_hooks/handle-websockets"
import { useQueryClient } from "@tanstack/react-query"

/** Reloads the queries of these endpoints, one after the other, whenever the core reports `event` */
export function useReloadOn(event: string, endpoints: readonly { key: string }[]) {
    const queryClient = useQueryClient()
    useWebsocketMessageListener({
        type: event,
        onMessage: async () => {
            for (const { key } of endpoints) await queryClient.invalidateQueries({ queryKey: [key] })
        },
    })
}
