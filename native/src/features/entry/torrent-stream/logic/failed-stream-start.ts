import type { Translate } from "@/lib/app-language"
import { playerSessionAtom } from "@/features/native-player/logic/native-player.atoms"
import { toastStreamStartError } from "@/features/native-player/logic/stream-start-error"
import type { createStore } from "jotai"

type FailedStart = Parameters<typeof toastStreamStartError>[0]

/**
 * A torrent or debrid stream that could not start is told once. The core ends a waiting player with the same reason
 * ("abort-open"), and the player or its mini card shows it; a toast on top only covered the card. That event travels in a
 * turn of its own (emitCoreEvent) and may come after the request's error, so this waits for it. A start that failed
 * before the player heard of it still gets the toast.
 */
export function reportFailedStreamStart(error: FailedStart, t: Translate, store: ReturnType<typeof createStore>) {
    setTimeout(() => {
        const { active, playbackError } = store.get(playerSessionAtom)
        if (active && playbackError === String(error.response?.data?.error ?? error.message ?? "")) return
        toastStreamStartError(error, t, store)
    }, 0)
}
