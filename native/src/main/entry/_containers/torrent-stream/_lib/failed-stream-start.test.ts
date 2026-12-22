import { toast } from "@/components/ui/toast/toast-store"
import { nativePlayer_initialState, nativePlayer_stateAtom } from "@/main/_features/native-player/native-player.atoms"
import { createStore } from "jotai"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { reportFailedStreamStart } from "./failed-stream-start"

vi.mock("@/components/ui/toast/toast-store", () => ({ toast: { error: vi.fn() } }))

const en = (english: string) => english
const reason = "could not find episode 2 in torrent"
const failure = { response: { data: { error: reason } } }

describe("a stream that could not start", () => {
    const store = createStore()
    beforeEach(() => {
        vi.useFakeTimers()
        vi.mocked(toast.error).mockClear()
        store.set(nativePlayer_stateAtom, { ...nativePlayer_initialState, active: true })
    })
    afterEach(() => { vi.useRealTimers() })

    it("is told by the player alone, also when its event comes after the request's error", () => {
        // the core sends its event first, in a timer (emitCoreEvent); the request's error is there before it arrives
        setTimeout(() => store.set(nativePlayer_stateAtom, { ...nativePlayer_initialState, active: true, playbackError: reason }), 0)
        reportFailedStreamStart(failure, en, store)
        vi.runAllTimers()
        expect(toast.error).not.toHaveBeenCalled()
    })

    it("gets the toast when the player shows no error or another one", () => {
        reportFailedStreamStart(failure, en, store)
        vi.runAllTimers()
        expect(toast.error).toHaveBeenCalledTimes(1)
        store.set(nativePlayer_stateAtom, { ...nativePlayer_initialState, active: true, playbackError: "an older one" })
        reportFailedStreamStart(failure, en, store)
        vi.runAllTimers()
        expect(toast.error).toHaveBeenCalledTimes(2)
    })

    it("stays silent after the user closed the player", () => {
        store.set(nativePlayer_stateAtom, nativePlayer_initialState)
        reportFailedStreamStart(failure, en, store)
        vi.runAllTimers()
        expect(toast.error).not.toHaveBeenCalled()
    })
})
