import React from "react"

/** Where playback stands; ticks every 500 ms, so only the parts that show it read it (not the whole player screen) */
export type PlayerTime = { position: number, buffered: number }

export type PlayerTimeStore = {
    get: () => PlayerTime
    /** `silent`: while rendering (a new episode resets it); `notify` follows after the commit */
    set: (next: Partial<PlayerTime>, silent?: boolean) => void
    notify: () => void
    subscribe: (listener: () => void) => () => void
}

export function createPlayerTimeStore(): PlayerTimeStore {
    let value: PlayerTime = { position: 0, buffered: 0 }
    const listeners = new Set<() => void>()
    const notify = () => {
        for (const listener of [...listeners]) listener()
    }
    return {
        get: () => value,
        set(next, silent = false) {
            const position = next.position ?? value.position
            const buffered = next.buffered ?? value.buffered
            if (position === value.position && buffered === value.buffered) return
            value = { position, buffered }
            if (!silent) notify()
        },
        notify,
        subscribe(listener) {
            listeners.add(listener)
            return () => {
                listeners.delete(listener)
            }
        },
    }
}

/** The selected part of the time; the component draws again only when it changes (return a primitive or a kept object) */
export function usePlayerTime<T>(store: PlayerTimeStore, select: (time: PlayerTime) => T): T {
    const snapshot = () => select(store.get())
    return React.useSyncExternalStore(store.subscribe, snapshot, snapshot)
}

/** Whether the bars are shown. Outside React state: a tap on the picture must not draw the whole player screen again */
export type BarsStore = {
    get: () => boolean
    set: (shown: boolean) => void
    subscribe: (listener: () => void) => () => void
}

export function createBarsStore(): BarsStore {
    let shown = true
    const listeners = new Set<() => void>()
    return {
        get: () => shown,
        set(next) {
            if (next === shown) return
            shown = next
            for (const listener of [...listeners]) listener()
        },
        subscribe(listener) {
            listeners.add(listener)
            return () => {
                listeners.delete(listener)
            }
        },
    }
}

export function useBarsShown(bars: BarsStore): boolean {
    return React.useSyncExternalStore(bars.subscribe, bars.get, bars.get)
}

/**
 * The time as the bars show it: hidden (or fading out) they keep the last time, so a tick never redraws their layer in
 * the middle of the fade; shown again they catch up at once.
 */
export function barsTimeStore(time: PlayerTimeStore, bars: BarsStore): PlayerTimeStore {
    let held = time.get()
    return {
        ...time,
        get() {
            if (bars.get()) held = time.get()
            return held
        },
        subscribe(listener) {
            const whenShown = () => {
                if (bars.get()) listener()
            }
            const stops = [time.subscribe(whenShown), bars.subscribe(whenShown)]
            return () => stops.forEach(stop => stop())
        },
    }
}
