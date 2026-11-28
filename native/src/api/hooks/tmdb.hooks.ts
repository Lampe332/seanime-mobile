// geschrieben nach: mediaserver.hooks.ts; die Routen sind core/tmdb/tmdb.ts

import { useQueryClient } from "@tanstack/react-query"
import { useServerMutation, useServerQuery } from "../client/requests"

/*
 * TMDB on the settings page: whether a token is kept, and keeping or removing it. The routes are the app's own, so they
 * have their own list here instead of the generated endpoints.ts (core.test.ts reads both).
 */

export const TMDB_ENDPOINTS = {
    GetTmdbStatus: { key: "TMDB-get-status", methods: ["GET"] as const, endpoint: "/api/v1/tmdb/status" },
    SaveTmdbToken: { key: "TMDB-save-token", methods: ["POST"] as const, endpoint: "/api/v1/tmdb/token" },
}

/** core/tmdb/tmdb.ts `TmdbStatus`; never carries the token */
export type TmdbStatus = { enabled: boolean }

/** `null` removes the token */
export type SaveTmdbToken_Variables = { token: string | null }

/** The core's text for a token TMDB refused (core/tmdb/client.ts TMDB_TOKEN_INVALID) */
export const TMDB_TOKEN_INVALID = "The TMDB token is not valid"

const E = TMDB_ENDPOINTS

export function useTmdbStatus() {
    return useServerQuery<TmdbStatus>({
        endpoint: E.GetTmdbStatus.endpoint,
        method: E.GetTmdbStatus.methods[0],
        queryKey: [E.GetTmdbStatus.key],
        enabled: true,
    })
}

export function useSaveTmdbToken(onError: (message: string) => void) {
    const queryClient = useQueryClient()
    return useServerMutation<TmdbStatus, SaveTmdbToken_Variables>({
        endpoint: E.SaveTmdbToken.endpoint,
        method: E.SaveTmdbToken.methods[0],
        mutationKey: [E.SaveTmdbToken.key],
        onSuccess: async data => {
            if (data) queryClient.setQueryData([E.GetTmdbStatus.key], data)
            else void queryClient.invalidateQueries({ queryKey: [E.GetTmdbStatus.key] })
        },
        // the settings row says why in the app's language: no toast with the core's English text
        onError: async error => onError(error.response?.data?.error ?? ""),
    })
}
