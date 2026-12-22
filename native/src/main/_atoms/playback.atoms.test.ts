import { createStore } from "jotai"
import { expect, it } from "vitest"
import { __playback_dropPlayNextAtom, __playback_playNext } from "./playback.atoms"

it("leaving an anime page drops its own Continue, not the one for the next page", () => {
    const store = createStore()
    store.set(__playback_playNext, 5)
    store.set(__playback_dropPlayNextAtom, "7")
    store.set(__playback_dropPlayNextAtom, null)
    expect(store.get(__playback_playNext)).toBe(5)
    store.set(__playback_dropPlayNextAtom, "5")
    expect(store.get(__playback_playNext)).toBe(null)
})
