import { nativePlayer_initialState, nativePlayer_stateAtom } from "@/main/_features/native-player/native-player.atoms"
import { createStore } from "jotai"
import { describe, expect, it, vi } from "vitest"
import { cancelWhenClosed, wasCancelled } from "./cancel-when-closed"

const open = { ...nativePlayer_initialState, active: true }

describe("a debrid stream that is still being prepared", () => {
    it("is cancelled once when the user closes the player", () => {
        const store = createStore()
        const cancel = vi.fn()
        cancelWhenClosed(store, new Promise(() => undefined), cancel)
        store.set(nativePlayer_stateAtom, open)
        store.set(nativePlayer_stateAtom, { ...open, loadingState: "Waiting" })
        expect(cancel).not.toHaveBeenCalled()
        store.set(nativePlayer_stateAtom, nativePlayer_initialState)
        store.set(nativePlayer_stateAtom, open)
        store.set(nativePlayer_stateAtom, nativePlayer_initialState)
        expect(cancel).toHaveBeenCalledTimes(1)
    })

    it.each([true, false])("is left alone once the start has ended (worked: %s)", async worked => {
        const start = worked ? Promise.resolve(true) : Promise.reject(new Error("no"))
        const store = createStore()
        const cancel = vi.fn()
        store.set(nativePlayer_stateAtom, open)
        cancelWhenClosed(store, start, cancel)
        await start.catch(() => undefined)
        await Promise.resolve()
        store.set(nativePlayer_stateAtom, nativePlayer_initialState)
        expect(cancel).not.toHaveBeenCalled()
    })

    it("knows the core's cancel from other failures", () => {
        expect(wasCancelled({ response: { data: { error: "debrid: the stream was cancelled" } } })).toBe(true)
        expect(wasCancelled({ response: { data: { error: "debrid: Provider not set" } } })).toBe(false)
    })
})
