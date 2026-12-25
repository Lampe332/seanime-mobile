import { type SeaError, type TimeLimit, useServerMutation, useServerQuery } from "@/api/client/requests"
import type { HttpMethod } from "@/api/generated/endpoints"
import { reloadAll } from "@/api/hooks/list-reload"
import { toast } from "@/components/ui/toast/toast-store"
import type { Nullish } from "@/types/common"
import { type UseMutationOptions, useQueryClient, type UseQueryOptions } from "@tanstack/react-query"

/*
 * Queries and mutations from an entry of API_ENDPOINTS: address, method and the first part of the key come from the
 * entry, a hook only says what is special about it.
 */

export type CoreRoute = { key: string, endpoint: string, methods: readonly [HttpMethod, ...HttpMethod[]] }

export function addressOf(route: CoreRoute, id: Nullish<string | number>): string {
    return route.endpoint.replace("{id}", () => String(id))
}

/** `id` fills {id} in the address and is the key's second part; `key` names further parts */
export type CoreQueryOptions<R> = Omit<UseQueryOptions<R | undefined, SeaError, R | undefined>, "queryKey" | "queryFn"> & {
    id?: Nullish<string | number>
    key?: readonly unknown[]
    data?: unknown
    muteError?: boolean
    timeLimit?: TimeLimit
}

export function useCoreQuery<R>(route: CoreRoute, { id, key = [], ...options }: CoreQueryOptions<R> = {}) {
    const hasId = route.endpoint.includes("{id}")
    return useServerQuery<R>({
        enabled: true,
        ...options,
        endpoint: hasId ? addressOf(route, id) : route.endpoint,
        method: route.methods[0],
        queryKey: hasId ? [route.key, String(id), ...key] : [route.key, ...key],
    })
}

/** Reads every query of these routes again; the promise ends when all have answered */
export function useReload() {
    const queryClient = useQueryClient()
    return (...routes: CoreRoute[]) => reloadAll(queryClient, routes.map(route => [route.key]))
}

/**
 * After a success first `reload` is read again and waited for, then the toast says `message`. A hook with another order
 * brings its own `onSuccess` instead. An `onError` replaces the usual toast, and only when there is one.
 */
export type CoreMutationOptions<R, V> = UseMutationOptions<R | undefined, SeaError, V, unknown> & {
    key?: readonly unknown[]
    timeLimit?: TimeLimit
    reload?: CoreRoute[]
    message?: (variables: V) => string
}

export function useCoreMutation<R = void, V = void>(route: CoreRoute, options: CoreMutationOptions<R, V> = {}) {
    const { key = [], reload = [], message, onError, ...rest } = options
    const reloadRoutes = useReload()
    return useServerMutation<R, V>({
        mutationKey: [route.key, ...key],
        onSuccess: async (_data, variables) => {
            await reloadRoutes(...reload)
            if (message) toast.success(message(variables))
        },
        ...rest,
        ...(onError && { onError }),
        endpoint: route.endpoint,
        method: route.methods[0],
    })
}
