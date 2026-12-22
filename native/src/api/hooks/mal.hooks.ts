// geschrieben nach: trackers.hooks.ts; die Routen sind core/mal (Bauplan MAL Teil A, S1 und S3)

import { type QueryClient, useQueryClient } from "@tanstack/react-query"
import { buildSeaQuery, useServerMutation, useServerQuery } from "../client/requests"

/*
 * MyAnimeList as the list service on Settings › Tracking services: its status, the sign-in in the browser, signing out,
 * the choice of the list service and the titles without an AniList counterpart. The app's own routes, so their own list
 * here (core.test.ts reads it).
 */

export const MAL_ENDPOINTS = {
    GetMalStatus: { key: "MAL-status", methods: ["GET"] as const, endpoint: "/api/v1/mal/status" },
    StartMalLogin: { key: "MAL-login-start", methods: ["POST"] as const, endpoint: "/api/v1/mal/login/start" },
    FinishMalLogin: { key: "MAL-login-finish", methods: ["POST"] as const, endpoint: "/api/v1/mal/login/finish" },
    LogoutMal: { key: "MAL-logout", methods: ["POST"] as const, endpoint: "/api/v1/mal/logout" },
    ChooseListService: { key: "MAL-list-service", methods: ["POST"] as const, endpoint: "/api/v1/mal/list-service" },
    GetMalUnmatched: { key: "MAL-unmatched", methods: ["GET"] as const, endpoint: "/api/v1/mal/unmatched" },
}

const E = MAL_ENDPOINTS

export type ListService = "anilist" | "mal"

export type MalStatus = {
    available: boolean
    connected: boolean
    signedOut: boolean
    username: string | null
    listService: ListService
    unmatched: number
    waiting: number
}

export type MalUnmatchedTitle = { malId: number, kind: "ANIME" | "MANGA", title: string | null }

export type MalLoginAnswer = { state: string, code: string | null, error: string | null }

export type ListService_Variables = { service: ListService, discardWaiting?: boolean }

export function keepMalStatus(queryClient: QueryClient, status: MalStatus | undefined) {
    if (!status) return
    queryClient.setQueryData([E.GetMalStatus.key], status)
    void queryClient.invalidateQueries({ queryKey: [E.GetMalUnmatched.key] })
}

export function useMalStatus() {
    return useServerQuery<MalStatus>({
        endpoint: E.GetMalStatus.endpoint,
        method: E.GetMalStatus.methods[0],
        queryKey: [E.GetMalStatus.key],
        enabled: true,
    })
}

export function useMalUnmatched(enabled: boolean) {
    return useServerQuery<MalUnmatchedTitle[]>({
        endpoint: E.GetMalUnmatched.endpoint,
        method: E.GetMalUnmatched.methods[0],
        queryKey: [E.GetMalUnmatched.key],
        enabled,
    })
}

export function useStartMalLogin() {
    return useServerMutation<{ url: string }, { redirectUri: string }>({
        endpoint: E.StartMalLogin.endpoint,
        method: E.StartMalLogin.methods[0],
        mutationKey: [E.StartMalLogin.key],
        // the section says why, in the app's language
        onError: async () => undefined,
    })
}

/** Signing out also takes the lists back to AniList: every list on screen is read again */
export function useLogoutMal() {
    const queryClient = useQueryClient()
    return useServerMutation<MalStatus>({
        endpoint: E.LogoutMal.endpoint,
        method: E.LogoutMal.methods[0],
        mutationKey: [E.LogoutMal.key],
        onSuccess: async data => {
            keepMalStatus(queryClient, data)
            await queryClient.invalidateQueries()
        },
    })
}

/** A 409 `{ waiting }` comes back to the caller, which asks before discarding */
export function useChooseListService() {
    const queryClient = useQueryClient()
    return useServerMutation<MalStatus, ListService_Variables>({
        endpoint: E.ChooseListService.endpoint,
        method: E.ChooseListService.methods[0],
        mutationKey: [E.ChooseListService.key],
        onSuccess: async data => {
            keepMalStatus(queryClient, data)
            await queryClient.invalidateQueries()
        },
        onError: async () => undefined,
    })
}

/** The way back from the browser (app-links-handler.ts): the only call that finishes the sign-in */
export async function finishMalLogin(answer: MalLoginAnswer): Promise<MalStatus | undefined> {
    return buildSeaQuery<MalStatus>({
        endpoint: E.FinishMalLogin.endpoint,
        method: E.FinishMalLogin.methods[0],
        data: { state: answer.state, ...(answer.code ? { code: answer.code } : {}), ...(answer.error ? { error: answer.error } : {}) },
    })
}
