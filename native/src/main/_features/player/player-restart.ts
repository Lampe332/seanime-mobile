import type { DebridStartStream_Variables, TorrentstreamStartStream_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"

/** The request behind the stream the player waits for: "Try again" sends it once more when it failed before it played */
export type StreamStart =
    | { kind: "torrent", request: TorrentstreamStartStream_Variables }
    | { kind: "debrid", request: DebridStartStream_Variables }

type SentRequest = { options: { mutationKey?: readonly unknown[] }, state: { submittedAt: number, variables?: unknown } }

/** The torrent or debrid start sent last (react-query's mutations); one that only prepares the next episode is none. */
export function latestStreamStart(requests: readonly SentRequest[]): StreamStart | null {
    let latest: { start: StreamStart, at: number } | null = null
    for (const { options, state } of requests) {
        const key = options.mutationKey?.[0]
        const at = state.submittedAt
        if (!state.variables || (latest && at < latest.at)) continue
        if (key === API_ENDPOINTS.TORRENTSTREAM.TorrentstreamStartStream.key) {
            const request = state.variables as TorrentstreamStartStream_Variables
            if (!request.preload) latest = { start: { kind: "torrent", request }, at }
        } else if (key === API_ENDPOINTS.DEBRID.DebridStartStream.key) {
            latest = { start: { kind: "debrid", request: state.variables as DebridStartStream_Variables }, at }
        }
    }
    return latest?.start ?? null
}
