import { coreRequestFor, serverOffError } from "@/api/client/core-switch"
import { isFeatureDisabled, isSignInFailure, requestErrorText } from "@/api/client/request-errors"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/language/app-language"
import { requestErrorSummary } from "@/lib/helpers/log-safe"
import { serverAuthTokenAtom } from "@/state/server-status.atoms"
import { useMutation, type UseMutationOptions, useQuery, type UseQueryOptions } from "@tanstack/react-query"
import type { AxiosError } from "axios"
import { getDefaultStore, useAtomValue } from "jotai"
import { RESET } from "jotai/utils"
import { useCallback, useEffect } from "react"

/*
 * The app's only way to its core. Nothing here goes over HTTP; a failure keeps the form of an axios error, because
 * screens and hooks read its status and `{ error }`.
 */

export type SeaError = AxiosError<{ error: string }>

type Method = "POST" | "GET" | "PATCH" | "DELETE" | "PUT"
type Target = { endpoint: string, method: Method }

export type TimeLimit = { ms: number, message: string }

export async function buildSeaQuery<T, D = any>({ endpoint, method, data, params }: Target & { data?: D, params?: D, password?: string }): Promise<T | undefined> {
    const ask = coreRequestFor<T>(method, endpoint)
    if (!ask) throw serverOffError(method, endpoint)
    return ask(data, params)
}

export class TimeLimitError extends Error {}

/** Fails with a TimeLimitError when the answer takes longer; the request itself goes on unheard */
export function withTimeLimit<T>(request: Promise<T>, timeLimit?: TimeLimit): Promise<T> {
    if (!timeLimit) return request
    let timer: ReturnType<typeof setTimeout>
    const tooLate = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new TimeLimitError(timeLimit.message)), timeLimit.ms)
    })
    return Promise.race([request, tooLate]).finally(() => clearTimeout(timer))
}

let forgetting = false

/** A refused password is forgotten, also the stored one; true when that was the failure */
function handledAsSignIn(error: SeaError): boolean {
    if (!isSignInFailure(error.response?.status, error.response?.data)) return false
    if (!forgetting) {
        forgetting = true
        try {
            getDefaultStore().set(serverAuthTokenAtom, RESET)
        }
        finally {
            forgetting = false
        }
    }
    return true
}

function showMutationError(error: SeaError) {
    if (error instanceof TimeLimitError) {
        toast.error(error.message)
        return
    }
    if (handledAsSignIn(error)) return
    console.log("Mutation error", requestErrorSummary(error))
    const text = requestErrorText(error.response?.data)
    if (isFeatureDisabled(text)) toast.warning(tr("This feature is disabled", "Diese Funktion ist ausgeschaltet"))
    else if (text) toast.error(text)
}

function showQueryError(error: SeaError) {
    if (handledAsSignIn(error)) return
    console.log("Server error", requestErrorSummary(error))
    const text = requestErrorText(error.response?.data)
    if (text && !isFeatureDisabled(text)) toast.error(text)
}

export function useSeaQuery() {
    const password = useAtomValue(serverAuthTokenAtom)
    // callers name it in their dependency lists
    const seaFetch = useCallback(
        <T, D = any>(endpoint: string, method: Method, data?: D, params?: D) => buildSeaQuery<T, D>({ endpoint, method, data, params, password }),
        [password],
    )
    return { seaFetch }
}

type ServerMutationProps<R, V> = UseMutationOptions<R | undefined, SeaError, V, unknown> & Target & { timeLimit?: TimeLimit }

export function useServerMutation<R = void, V = void>({ endpoint, method, timeLimit, ...options }: ServerMutationProps<R, V>) {
    const password = useAtomValue(serverAuthTokenAtom)
    return useMutation<R | undefined, SeaError, V, unknown>({
        mutationFn: variables => withTimeLimit(buildSeaQuery<R, V>({ endpoint, method, data: variables, password }), timeLimit),
        onError: showMutationError,
        ...options,
    })
}

type ServerQueryProps<R, V> = UseQueryOptions<R | undefined, SeaError, R | undefined>
    & Target
    & { params?: V, data?: V, muteError?: boolean, timeLimit?: TimeLimit }

export function useServerQuery<R, V = any>({ endpoint, method, params, data, muteError, timeLimit, ...options }: ServerQueryProps<R, V>) {
    const password = useAtomValue(serverAuthTokenAtom)
    const query = useQuery<R | undefined, SeaError, R | undefined>({
        queryFn: () => withTimeLimit(buildSeaQuery<R, V>({ endpoint, method, params, data, password }), timeLimit),
        ...options,
    })
    const { error, isError } = query
    useEffect(() => {
        if (isError && !muteError) showQueryError(error)
    }, [error, isError, muteError])
    return query
}
