import type { NativePlayer_PlaybackInfo } from "@/api/types"
import { coreErrorText } from "@/api/client/core-error-text"
import type { NativePlayerState } from "@/main/_features/native-player/native-player.atoms"

export type CoreStreamEvent =
    /** a stream is on its way, with the text to wait by */
    | { type: "open-and-await", payload?: string | null }
    /** it will not come, with the reason unless it was called off */
    | { type: "abort-open", payload?: string | null }
    | { type: "watch", payload: NativePlayer_PlaybackInfo }
    | { type: "error", payload?: { error?: unknown } | null }

/** The player's state after an event of the core; null = the player is put away */
export function stateAfter(state: NativePlayerState, event: CoreStreamEvent): NativePlayerState | null {
    switch (event.type) {
        case "open-and-await":
            return { active: true, loadingState: coreErrorText(event.payload ?? ""), playbackInfo: null, playbackError: null }
        case "abort-open":
            if (!event.payload) return null
            // the reason stays on the screen until the user retries, picks something else or closes
            return state.active ? { active: true, loadingState: null, playbackInfo: null, playbackError: event.payload } : state
        case "watch":
            return { active: true, loadingState: null, playbackInfo: event.payload, playbackError: null }
        case "error":
            return { ...state, playbackError: errorReason(event.payload) }
    }
}

export function errorReason(payload: { error?: unknown } | null | undefined): string {
    return String(payload?.error ?? "")
}

/** A new stream over nothing or over a failed one starts as a fresh player; the next episode of a running one goes on in it */
export function startsFresh({ active, playbackError }: NativePlayerState): boolean {
    return !active || !!playbackError
}
