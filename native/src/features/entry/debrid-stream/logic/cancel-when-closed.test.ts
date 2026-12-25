import { emptyPlayerSession, playerSessionAtom } from "@/features/native-player/logic/native-player.atoms"
import { createStore } from "jotai"
import { describe, expect, it, vi } from "vitest"
import { cancelWhenClosed, wasCancelled } from "./cancel-when-closed"

const open = { ...emptyPlayerSession, active: true }

describe("a debrid stream that is still being prepared", () => {
    it("is cancelled once when the user closes the player", () => {
        const store = createStore()
        const cancel = vi.fn()
        cancelWhenClosed(store, new Promise(() => undefined), cancel)
        store.set(playerSessionAtom, open)
        store.set(playerSessionAtom, { ...open, loadingState: "Waiting" })
        expect(cancel).not.toHaveBeenCalled()
        store.set(playerSessionAtom, emptyPlayerSession)
        store.set(playerSessionAtom, open)
        store.set(playerSessionAtom, emptyPlayerSession)
        expect(cancel).toHaveBeenCalledTimes(1)
    })

    it.each([true, false])("is left alone once the start has ended (worked: %s)", async worked => {
        const start = worked ? Promise.resolve(true) : Promise.reject(new Error("no"))
        const store = createStore()
        const cancel = vi.fn()
        store.set(playerSessionAtom, open)
        cancelWhenClosed(store, start, cancel)
        await start.catch(() => undefined)
        await Promise.resolve()
        store.set(playerSessionAtom, emptyPlayerSession)
        expect(cancel).not.toHaveBeenCalled()
    })

    it("knows the core's cancel from other failures", () => {
        expect(wasCancelled({ response: { data: { error: "debrid: the stream was cancelled" } } })).toBe(true)
        expect(wasCancelled({ response: { data: { error: "debrid: Provider not set" } } })).toBe(false)
    })
})
