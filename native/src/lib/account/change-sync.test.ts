// geschrieben nach: lib/account/change-sync.ts und account-server/src/routes.ts (UPLOAD_LIMIT 30 je Stunde); Zeiten erfunden

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CHANGE_GAP_MS, CHANGE_LONG_GAP_MS, CHANGE_QUICK_UPLOADS, createChangeSync } from "./change-sync"

const SECOND = 1000
const MINUTE = 60 * SECOND

function harness() {
    const state = { changes: 0, ready: true, online: true, uploads: [] as number[], running: 0, most: 0, takes: 0, sync: async () => true as boolean }
    const watcher = createChangeSync({
        mark: async () => String(state.changes),
        ready: () => state.ready,
        online: () => state.online,
        sync: async () => {
            state.uploads.push(Date.now())
            state.most = Math.max(state.most, ++state.running)
            if (state.takes) await new Promise(resolve => setTimeout(resolve, state.takes))
            try {
                return await state.sync()
            }
            finally {
                state.running--
            }
        },
        now: Date.now,
        every: (ms, run) => {
            const id = setInterval(run, ms)
            return () => clearInterval(id)
        },
    })
    const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
    /** Something changes every second for `ms` */
    const move = async (ms: number) => {
        for (let gone = 0; gone < ms; gone += SECOND) {
            state.changes++
            await pass(SECOND)
        }
    }
    return { state, watcher, pass, move }
}

describe("upload after a change", () => {
    beforeEach(() => void vi.useFakeTimers())
    afterEach(() => void vi.useRealTimers())

    it("does nothing without a change", async () => {
        const h = harness()
        h.watcher.front()
        await h.pass(10 * MINUTE)
        expect(h.state.uploads).toHaveLength(0)
    })

    it("waits for 5 seconds of quiet, then uploads once", async () => {
        const h = harness()
        h.watcher.front()
        await h.pass(SECOND)
        await h.move(12 * SECOND)
        await h.pass(4 * SECOND)
        expect(h.state.uploads).toHaveLength(0)
        await h.pass(6 * SECOND)
        expect(h.state.uploads).toHaveLength(1)
        await h.pass(10 * MINUTE)
        expect(h.state.uploads).toHaveLength(1)
    })

    it("constant movement: at most one a minute, and an hour of it stays clearly under the server's 30", async () => {
        const h = harness()
        h.watcher.front()
        await h.move(60 * MINUTE)
        const gaps = h.state.uploads.slice(1).map((at, i) => at - h.state.uploads[i])
        expect(Math.min(...gaps)).toBeGreaterThanOrEqual(CHANGE_GAP_MS)
        expect(Math.min(...gaps.slice(CHANGE_QUICK_UPLOADS - 1))).toBeGreaterThanOrEqual(CHANGE_LONG_GAP_MS)
        expect(h.state.uploads.length).toBeGreaterThan(CHANGE_QUICK_UPLOADS)
        expect(h.state.uploads.length).toBeLessThanOrEqual(17)
    })

    it("what the sync itself writes ends in one look without the server, no loop, and does not delay the next change", async () => {
        const h = harness()
        // the first sync writes data of the account; the engine then finds the package unchanged
        h.state.sync = async () => h.state.uploads.length === 1 ? (h.state.changes++, true) : h.state.uploads.length !== 2
        h.watcher.front()
        await h.pass(SECOND)
        h.state.changes++
        await h.pass(10 * MINUTE)
        expect(h.state.uploads).toHaveLength(2)
        h.state.changes++
        await h.pass(10 * SECOND)
        expect(h.state.uploads).toHaveLength(3)
    })

    it("never runs two at the same time", async () => {
        const h = harness()
        h.state.takes = 3 * MINUTE
        h.watcher.front()
        await h.move(10 * MINUTE)
        expect(h.state.uploads.length).toBeGreaterThan(1)
        expect(h.state.most).toBe(1)
    })

    it("does nothing without network and uploads the change once it is back", async () => {
        const h = harness()
        h.state.online = false
        h.watcher.front()
        await h.pass(SECOND)
        h.state.changes++
        await h.pass(10 * MINUTE)
        expect(h.state.uploads).toHaveLength(0)
        h.state.online = true
        await h.pass(3 * SECOND)
        expect(h.state.uploads).toHaveLength(1)
    })

    it("does nothing without an account", async () => {
        const h = harness()
        h.state.ready = false
        h.watcher.front()
        await h.move(5 * MINUTE)
        expect(h.state.uploads).toHaveLength(0)
    })

    it("a failure is silent, is not tried again by itself and keeps the gap", async () => {
        const h = harness()
        h.state.sync = async () => {
            throw new Error("server away")
        }
        h.watcher.front()
        await h.pass(SECOND)
        h.state.changes++
        await h.pass(10 * SECOND)
        expect(h.state.uploads).toHaveLength(1)
        h.state.changes++
        await h.pass(40 * SECOND)
        expect(h.state.uploads).toHaveLength(1)
        await h.pass(5 * MINUTE)
        expect(h.state.uploads).toHaveLength(2)
    })

    it("stands still in the background and looks again in front", async () => {
        const h = harness()
        h.watcher.front()
        await h.pass(SECOND)
        h.watcher.stop()
        h.state.changes++
        await h.pass(10 * MINUTE)
        expect(h.state.uploads).toHaveLength(0)
        h.watcher.front()
        await h.pass(10 * SECOND)
        expect(h.state.uploads).toHaveLength(1)
    })
})
