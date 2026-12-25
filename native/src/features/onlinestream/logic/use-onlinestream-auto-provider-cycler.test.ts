import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// React's hooks, small: state, refs and effects of one component, rendered until nothing changes any more
const hooks = vi.hoisted(() => ({ cells: [] as any[], at: 0, dirty: false, effects: [] as (() => void)[] }))
vi.mock("react", async importOriginal => {
    const actual = await importOriginal<any>()
    const changed = (a?: unknown[], b?: unknown[]) => !a || !b || a.some((value, i) => !Object.is(value, b[i]))
    const cell = (init: () => any) => hooks.cells[hooks.at++] ??= init()
    const useEffect = (run: () => any, deps?: unknown[]) => {
        const kept = cell(() => ({}))
        if (!changed(kept.deps, deps)) return
        kept.deps = deps
        hooks.effects.push(() => {
            kept.cleanup?.()
            kept.cleanup = run()
        })
    }
    const own = {
        useState: (init: any) => {
            const kept = cell(() => ({ value: typeof init === "function" ? init() : init }))
            kept.set ??= (next: any) => {
                const value = typeof next === "function" ? next(kept.value) : next
                if (Object.is(value, kept.value)) return
                kept.value = value
                hooks.dirty = true
            }
            return [kept.value, kept.set]
        },
        useRef: (init: any) => cell(() => ({ current: init })),
        useMemo: (make: () => any, deps?: unknown[]) => {
            const kept = cell(() => ({}))
            if (changed(kept.deps, deps)) Object.assign(kept, { deps, value: make() })
            return kept.value
        },
        useCallback: (fn: any, deps?: unknown[]) => own.useMemo(() => fn, deps),
        useEffect, useLayoutEffect: useEffect, useInsertionEffect: useEffect,
    }
    return { ...actual, ...own, default: { ...actual.default, ...own } }
})

import { cyclerFailureText, PLAYBACK_TIMEOUT_MS } from "./onlinestream-provider-trial"
import { useOnlinestreamAutoProviderCycler } from "./use-onlinestream-auto-provider-cycler"

const TIMED_OUT = cyclerFailureText("playback timeout", en => en)

function page() {
    const setPlaybackError = vi.fn()
    const refreshEpisodeSource = vi.fn(() => new Promise<undefined>(() => {}))
    const source = { videoSources: [{ server: "VidMoly", url: "a" }] }
    let props: any = {
        mediaId: 1, provider: "aniworld", server: "VidMoly", url: null, sourceKey: "", providerExtensions: [], dubbed: false, sourceDubbed: false,
        currentEpisodeNumber: 1, episodeListResponse: { episodes: [{ number: 1 }] }, episodeListLoading: false, isEpisodeListFetched: true,
        isEpisodeListError: false, episodeSource: source, episodeSourceLoading: false, isEpisodeSourceError: false, playbackError: null,
        setProvider: vi.fn(), setServer: vi.fn(), setSelectedEpisodeNumber: vi.fn(), setUrl: vi.fn(), reloadStream: vi.fn(),
        setPlaybackError, refreshEpisodeSource,
    }
    let cycler: ReturnType<typeof useOnlinestreamAutoProviderCycler>
    const render = (next: object = {}) => {
        props = { ...props, ...next }
        do {
            hooks.dirty = false
            hooks.at = 0
            // eslint-disable-next-line react-hooks/rules-of-hooks -- render() is the component here, the hooks above are its React
            cycler = useOnlinestreamAutoProviderCycler(props)
            hooks.effects.splice(0).forEach(run => run())
        } while (hooks.dirty)
    }
    return {
        setPlaybackError, refreshEpisodeSource,
        cycler: () => cycler,
        /** as the page does it: the new source first without a stream, then with it */
        open: (sourceKey: string, more: object = {}) => {
            render({ url: null, sourceKey, ...more })
            render({ url: sourceKey })
        },
        wait: (ms: number) => {
            vi.advanceTimersByTime(ms)
            render()
        },
    }
}

describe("a stream that never answers", () => {
    beforeEach(() => {
        Object.assign(hooks, { cells: [], at: 0, dirty: false, effects: [] })
        vi.useFakeTimers()
    })
    afterEach(() => {
        vi.useRealTimers()
    })

    it("says so after the playback limit, without a second wait", () => {
        const p = page()
        p.open("sub")
        p.wait(PLAYBACK_TIMEOUT_MS - 1)
        expect(p.setPlaybackError).not.toHaveBeenCalledWith(TIMED_OUT)
        p.wait(1)
        expect(p.setPlaybackError).toHaveBeenLastCalledWith(TIMED_OUT)
        expect(p.refreshEpisodeSource).not.toHaveBeenCalled()
    })

    it("says so for the dub too, chosen on the same server while the sub played", () => {
        const p = page()
        p.open("sub")
        p.cycler().onLoadedMetadata()
        p.cycler().onTimeUpdate(300)
        p.open("dub", { dubbed: true, sourceDubbed: true })
        expect(p.cycler().hasPlayed()).toBe(false)
        p.wait(PLAYBACK_TIMEOUT_MS)
        expect(p.setPlaybackError).toHaveBeenLastCalledWith(TIMED_OUT)
    })

    it("says so for another quality too, chosen after the first one failed", () => {
        const p = page()
        p.open("1080p")
        p.wait(PLAYBACK_TIMEOUT_MS)
        p.setPlaybackError.mockClear()
        p.open("720p")
        p.wait(PLAYBACK_TIMEOUT_MS)
        expect(p.setPlaybackError).toHaveBeenLastCalledWith(TIMED_OUT)
    })

    it("asks for a fresh source after an error, as before", () => {
        const p = page()
        p.open("sub")
        p.cycler().onPlaybackError("Playback error: loading failed")
        expect(p.refreshEpisodeSource).toHaveBeenCalledTimes(1)
    })
})
