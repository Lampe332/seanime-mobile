import { nativePlayer_stateAtom } from "@/main/_features/native-player/native-player.atoms"
import type { createStore } from "jotai"

/** Until `start` has ended, closing the player calls `cancel` once: nobody waits for the stream any more */
export function cancelWhenClosed(store: ReturnType<typeof createStore>, start: Promise<unknown>, cancel: () => void) {
    let open = store.get(nativePlayer_stateAtom).active
    const stop = store.sub(nativePlayer_stateAtom, () => {
        const { active } = store.get(nativePlayer_stateAtom)
        if (open && !active) {
            stop()
            cancel()
        }
        open = active
    })
    start.then(stop, stop)
}

/** The start ended because it was cancelled (core/debrid/debrid.ts), not because it failed */
export function wasCancelled(error: unknown): boolean {
    return (error as { response?: { data?: { error?: unknown } } } | null)?.response?.data?.error === "debrid: the stream was cancelled"
}
