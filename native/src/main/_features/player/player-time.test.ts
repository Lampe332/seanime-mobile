import { describe, expect, it } from "vitest"
import { activeSkipSegment, sleepTimerExpired } from "./player-logic"
import { barsTimeStore, createBarsStore, createPlayerTimeStore } from "./player-time"

describe("createPlayerTimeStore", () => {
    it("starts at zero and keeps position and buffered apart", () => {
        const store = createPlayerTimeStore()
        expect(store.get()).toEqual({ position: 0, buffered: 0 })
        store.set({ position: 12 })
        store.set({ buffered: 30 })
        expect(store.get()).toEqual({ position: 12, buffered: 30 })
    })

    it("tells the listeners about a change only", () => {
        const store = createPlayerTimeStore()
        let calls = 0
        const stop = store.subscribe(() => calls++)
        store.set({ position: 5, buffered: 9 })
        store.set({ position: 5, buffered: 9 })
        expect(calls).toBe(1)
        stop()
        store.set({ position: 6 })
        expect(calls).toBe(1)
    })

    it("resets silently while rendering and tells the listeners on notify", () => {
        const store = createPlayerTimeStore()
        store.set({ position: 100, buffered: 120 })
        let calls = 0
        store.subscribe(() => calls++)
        store.set({ position: 0, buffered: 0 }, true)
        expect(calls).toBe(0)
        expect(store.get()).toEqual({ position: 0, buffered: 0 })
        store.notify()
        expect(calls).toBe(1)
    })

    it("a skip segment selected from the time stays the same object between ticks", () => {
        const store = createPlayerTimeStore()
        const segments = [{ start: 60, end: 150, label: "Opening" }] as Parameters<typeof activeSkipSegment>[0]
        const select = () => activeSkipSegment(segments, store.get().position)
        store.set({ position: 70 })
        const first = select()
        store.set({ position: 70.5 })
        expect(select()).toBe(first)
        store.set({ position: 151 })
        expect(select()).toBeNull()
    })
})

describe("createBarsStore", () => {
    it("starts shown and tells the bars about a change only", () => {
        const bars = createBarsStore()
        const seen: boolean[] = []
        const stop = bars.subscribe(() => seen.push(bars.get()))
        bars.set(true)
        bars.set(false)
        bars.set(false)
        bars.set(true)
        stop()
        bars.set(false)
        expect(seen).toEqual([false, true])
    })
})

describe("barsTimeStore", () => {
    it("keeps the time while the bars are hidden and catches up once when they come back", () => {
        const time = createPlayerTimeStore()
        const bars = createBarsStore()
        const shown = barsTimeStore(time, bars)
        const drawn: number[] = []
        shown.subscribe(() => drawn.push(shown.get().position))
        time.set({ position: 5 })
        bars.set(false)
        time.set({ position: 6 })
        time.set({ position: 7 })
        expect(shown.get().position).toBe(5)
        bars.set(true)
        time.set({ position: 8 })
        expect(drawn).toEqual([5, 7, 8])
    })

    it("stops listening to both", () => {
        const time = createPlayerTimeStore()
        const bars = createBarsStore()
        let calls = 0
        barsTimeStore(time, bars).subscribe(() => calls++)()
        time.set({ position: 1 })
        bars.set(false)
        bars.set(true)
        expect(calls).toBe(0)
    })
})

describe("sleepTimerExpired", () => {
    it("only a timer that ran out", () => {
        expect(sleepTimerExpired(1000, 2000)).toBe(true)
        expect(sleepTimerExpired(3000, 2000)).toBe(false)
        expect(sleepTimerExpired("episode", 2000)).toBe(false)
        expect(sleepTimerExpired(null, 2000)).toBe(false)
    })
})
