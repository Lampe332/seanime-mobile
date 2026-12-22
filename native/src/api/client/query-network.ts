import { type Query } from "@tanstack/react-query"

/*
 * What the query client knows about the network (client-providers.tsx). The core runs on the device and answers from its
 * stored data without a network, so no request ever waits for the connection (networkMode "always"); the connection only
 * says when a request that failed is worth another try.
 */

/** Android's own check of the network: false on a Wi-Fi without internet, true once it is confirmed; unknown counts as online */
export function isOnline(state: { isConnected?: boolean | null, isInternetReachable?: boolean | null }): boolean {
    return state.isConnected !== false && state.isInternetReachable !== false
}

/** Back online: only what failed is asked once more ("always": a failed read counts as fresh otherwise), the rest stays as it is */
export function refetchFailedOnReconnect(query: Pick<Query<any, any, any, any>, "state">): "always" | false {
    return query.state.status === "error" ? "always" : false
}
