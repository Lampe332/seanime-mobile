import { createStore } from "jotai"
import { expect, it } from "vitest"
import { dropPlayNextAtom, playNextAtom } from "./playback.atoms"

it("leaving an anime page drops its own Continue, not the one for the next page", () => {
    const store = createStore()
    store.set(playNextAtom, 5)
    store.set(dropPlayNextAtom, "7")
    store.set(dropPlayNextAtom, null)
    expect(store.get(playNextAtom)).toBe(5)
    store.set(dropPlayNextAtom, "5")
    expect(store.get(playNextAtom)).toBe(null)
})
