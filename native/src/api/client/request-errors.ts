import { failureText, generalFailureText } from "@/api/client/core-error-text"
import { tr } from "@/lib/language/app-language"

/*
 * What a failed request to the core means: whether the sign-in was refused, and the words for a toast. `data` is the
 * body of the failed answer, mostly `{ error }`.
 */

type AniListAnswer = { graphqlErrors?: { message?: unknown }[] } | null

const errorOf = (data: unknown): unknown => (typeof data === "object" && data !== null && "error" in data ? data.error : undefined)

/** The password was refused, or was tried too often */
export function isSignInFailure(status: number | undefined, data: unknown): boolean {
    const words = typeof data === "string" ? data : errorOf(data)
    const text = typeof words === "string" ? words.trim().toLowerCase() : ""
    if (status === 401) return !text || text.includes("unauthenticated") || text.includes("unauthorized")
    return status === 429 && text.includes("too many authentication attempts")
}

export function isFeatureDisabled(message: string): boolean {
    return message.includes("feature disabled")
}

/** The words for the toast; empty: nothing to say */
export function requestErrorText(data: unknown): string {
    if (typeof data === "string") return failureText(data)
    const found = errorOf(data)
    if (!found) return generalFailureText()
    const error = String(found)
    if (isFeatureDisabled(error)) return error
    if (error.includes("Too many requests")) {
        return tr("AniList is getting too many requests. Wait a moment and try again.", "AniList bekommt gerade zu viele Anfragen. Warte kurz und versuch es noch einmal.")
    }

    let answer: AniListAnswer
    try {
        answer = JSON.parse(error) as AniListAnswer
    }
    catch {
        // offline with nothing kept: the screen shows its own empty state
        return error.includes("no cached data") || error.includes("cache lookup failed") ? "" : failureText(error)
    }
    console.log("AniList error", answer)
    const message = answer?.graphqlErrors?.[0]?.message
    return message
        ? failureText(String(message))
        : tr("AniList is having problems right now. Try again later.", "AniList hat gerade Probleme. Versuch es später noch einmal.")
}
