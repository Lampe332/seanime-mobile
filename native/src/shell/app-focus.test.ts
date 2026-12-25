// Stress test 4.6.1 (D3d-A): swiped away during a torrent download and opened again, the same process builds a new
// interface; the torrent list stayed as it was, since react-query still counted the app as behind.
import { focusManager as focus } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { followAppState } from "./app-focus"

function app(state: string | null) {
    const listeners = new Set<(state: string) => void>()
    return {
        currentState: state,
        addEventListener: (_type: "change", listener: (state: string) => void) => {
            listeners.add(listener)
            return { remove: () => void listeners.delete(listener) }
        },
        become(next: string) {
            this.currentState = next
            listeners.forEach(listener => listener(next))
        },
    }
}

describe("followAppState", () => {
    beforeEach(() => focus.setFocused(undefined))

    it("a new interface in the same process is in front, though \"active\" came before it was built", () => {
        const phone = app("active")
        const first = followAppState(phone, focus, () => undefined)
        phone.become("background")
        expect(focus.isFocused()).toBe(false)
        first.remove()
        phone.become("active")
        followAppState(phone, focus, () => undefined)
        expect(focus.isFocused()).toBe(true)
    })

    it("built while still behind: in front as soon as \"active\" comes", () => {
        const phone = app("background")
        const onActive = vi.fn()
        followAppState(phone, focus, onActive)
        expect(focus.isFocused()).toBe(false)
        expect(onActive).not.toHaveBeenCalled()
        phone.become("active")
        expect(focus.isFocused()).toBe(true)
        expect(onActive).toHaveBeenCalledTimes(1)
    })

    it("a state not known yet does not hold the queries back", () => {
        for (const state of [null, "unknown"]) {
                focus.setFocused(false)
            followAppState(app(state), focus, () => undefined)
            expect(focus.isFocused()).toBe(true)
        }
    })
})
