import { afterEach, beforeEach, describe, expect, it } from "vitest"

import type { ExtensionManifest } from "../fetch-manifest"
import type { ExtensionPlace } from "../manage/installed"
import { ExtensionLoader } from "../manage/loader"
import { nodeSandboxEngine } from "../sandbox/node-engine"
import { SandboxError, type SandboxLimits } from "../sandbox/sandbox"

/* `wait` stands for the network: wait.example answers after the time in its address. */
const PAYLOAD = `
class Provider {
    async wait(name, ms) {
        console.log("start " + name)
        await fetch("https://wait.example/" + ms)
        console.log("end " + name)
        return name
    }
    async fail(name) { throw new Error("no " + name) }
    async fill() { const all = []; for (;;) all.push(new Array(100000).fill(1)) }
}`
const MANIFEST = { id: "waits", language: "javascript", type: "onlinestream-provider", payload: PAYLOAD } as unknown as ExtensionManifest

let log: string[]
let loader: ExtensionLoader
/** the waits for other work the app's watch was told of and that are still open */
let joined: number

const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

beforeEach(() => {
    log = []
    joined = 0
    const place = {
        engine: async () => nodeSandboxEngine,
        fetch: async (url: string) => {
            await pause(Number(url.split("/").pop()))
            return { status: 200, statusText: "OK", url, redirected: false, headers: new Headers(), text: async () => "" }
        },
        join: async <T>(pending: Promise<T>) => {
            joined++
            try {
                return await pending
            }
            finally {
                joined--
            }
        },
        log: (_id: string, _level: string, text: string) => void log.push(text),
    } as unknown as ExtensionPlace
    loader = new ExtensionLoader(place, async () => ({ memoryMb: 64, idleSeconds: 120 }))
})
afterEach(() => loader.closeAll())

const open = (limits?: Partial<SandboxLimits>) => loader.use(MANIFEST, {}, async () => undefined, limits)
const urgent = (name: string, ms: number, preferences = {}) => loader.call<string>(MANIFEST, preferences, "wait", name, ms)
async function behind(name: string, ms: number, method = "wait", wanted?: () => boolean, waited?: () => boolean): Promise<unknown> {
    let answer: PromiseSettledResult<unknown> | undefined
    await loader.callEach(MANIFEST, {}, method, [[name, ms]], (_index, result) => {
        answer = result
    }, { behind: true, wanted, waited })
    if (answer?.status !== "fulfilled") throw answer?.reason
    return answer.value
}
const kindOf = (work: Promise<unknown>) => work.then(() => "fine", error => (error instanceof SandboxError ? error.kind : String(error)))
const count = (line: string) => log.filter(entry => entry === line).length

describe("a call beside one in the background", () => {
    it("is done long before it, and the one in the background still answers", async () => {
        await open()
        const slow = behind("slow", 3000)
        await pause(100)
        const start = performance.now()
        expect(await urgent("tap", 50)).toBe("tap")
        const waited = performance.now() - start
        console.info(`[sandbox] a call beside a 3 s one in the background: ${waited.toFixed(0)} ms`)
        expect(waited).toBeLessThan(300)
        expect(log).toEqual(["start slow", "start tap", "end tap"])
        expect(await slow).toBe("slow")
        await pause(20)
        expect(joined).toBe(0)
        expect(await urgent("later", 10)).toBe("later")
    })

    it("two the user waits for stay one after the other", async () => {
        await open()
        const slow = behind("slow", 600)
        await pause(30)
        expect(await Promise.all([urgent("one", 100), urgent("two", 50)])).toEqual(["one", "two"])
        expect(log).toEqual(["start slow", "start one", "end one", "start two", "end two"])
        await slow
        log = []
        await Promise.all([urgent("one", 100), urgent("two", 50)])
        expect(log).toEqual(["start one", "end one", "start two", "end two"])
    })

    it("errors stay with their call", async () => {
        await open()
        const slow = behind("slow", 200)
        const failing = behind("it", 0, "fail")
        await expect(loader.call(MANIFEST, {}, "fail", "tap")).rejects.toMatchObject({ kind: "thrown", message: expect.stringContaining("no tap") })
        await expect(failing).rejects.toMatchObject({ kind: "thrown" })
        await expect(loader.call(MANIFEST, {}, "missing")).rejects.toMatchObject({ kind: "thrown" })
        expect(await slow).toBe("slow")
        expect(loader.openCount).toBe(1)
    })

    it("one nobody wants any more is not started", async () => {
        await open()
        const first = urgent("first", 100)
        let wanted = true
        const dropped = kindOf(behind("dropped", 10, "wait", () => wanted))
        wanted = false
        expect(await first).toBe("first")
        expect(await dropped).toBe("thrown")
        expect(count("start dropped")).toBe(0)
    })

    it("one that goes to the background lets the next one start", async () => {
        await open()
        const errand: { behind: boolean, onBehind?: () => void } = { behind: false }
        const answers: unknown[] = []
        const both = loader.callEach(MANIFEST, {}, "wait", [["quick", 50], ["slow", 800]], (index, result) => {
            answers[index] = result.status
            errand.behind = true
            errand.onBehind?.()
        }, errand)
        await pause(20)
        const start = performance.now()
        expect(await urgent("tap", 50)).toBe("tap")
        expect(performance.now() - start).toBeLessThan(500)
        expect(log).toEqual(["start quick", "start slow", "end quick", "start tap", "end tap"])
        await both
        expect(answers).toEqual(["fulfilled", "fulfilled"])
    })
})

describe("the end of the shared run", () => {
    it("no call is lost or run twice when one comes just as it ends", async () => {
        await open()
        for (let turn = 0; turn < 50; turn++) {
            const slow = behind(`slow ${turn}`, 10 + (turn % 4))
            // from well before the end to well after it, then as soon as the answer is there
            const tap = turn % 5 === 4 ? slow.then(() => urgent(`tap ${turn}`, 1)) : pause(6 + (turn % 13)).then(() => urgent(`tap ${turn}`, turn % 3))
            const next = slow.then(() => behind(`next ${turn}`, 1))
            expect(await Promise.all([slow, tap, next])).toEqual([`slow ${turn}`, `tap ${turn}`, `next ${turn}`])
        }
        for (let turn = 0; turn < 50; turn++) {
            for (const name of ["slow", "tap", "next"]) expect([count(`start ${name} ${turn}`), count(`end ${name} ${turn}`)]).toEqual([1, 1])
        }
        await pause(20)
        expect(joined).toBe(0)
    })
})

describe("a shared run that is cut off", () => {
    it("the time limit ends the background call; a late call the user waits for does not wait for that", async () => {
        await open({ timeMs: 900 })
        const slow = kindOf(behind("slow", 5000))
        await pause(50)
        expect(await urgent("early", 50)).toBe("early")
        await pause(350)
        const start = performance.now()
        expect(await urgent("late", 20)).toBe("late")
        expect(performance.now() - start).toBeLessThan(200)
        expect(await slow).toBe("time")
        expect(count("start late")).toBe(1)
        expect(joined).toBe(0)
    })

    it("a call that started late in the run and had not its whole time is done once more", async () => {
        await open({ timeMs: 900 })
        const slow = kindOf(behind("slow", 5000))
        await pause(600)
        expect(await urgent("late", 500)).toBe("late")
        expect(await slow).toBe("time")
        expect([count("start late"), count("end late")]).toEqual([2, 1])
    })

    it("one in the background the user waits for by now is done once more, the others are not", async () => {
        await open({ memoryBytes: 24 * 1024 * 1024 })
        const left = kindOf(behind("left", 400))
        const taken = behind("taken", 400, "wait", undefined, () => true)
        await pause(50)
        expect(await kindOf(behind("fill", 0, "fill"))).toBe("memory")
        expect(await left).not.toBe("fine")
        expect(await taken).toBe("taken")
        expect([count("end left"), count("end taken")]).toEqual([0, 1])
    })

    it("a call that was running when the time ran out says so, one that had not started runs again", async () => {
        await open({ timeMs: 900 })
        const slow = kindOf(behind("slow", 5000))
        await pause(50)
        const running = kindOf(urgent("running", 5000))
        const waiting = urgent("waiting", 20)
        expect(await Promise.all([slow, running])).toEqual(["time", "time"])
        expect(await waiting).toBe("waiting")
        expect(count("start waiting")).toBe(1)
    })

    it("a call without memory closes the sandbox; the others end, the user's is done once more", async () => {
        await open({ memoryBytes: 24 * 1024 * 1024 })
        const slow = kindOf(behind("slow", 5000))
        await pause(50)
        const tap = urgent("tap", 400)
        await pause(50)
        const filling = kindOf(behind("fill", 0, "fill"))
        expect(await filling).toBe("memory")
        expect(await slow).not.toBe("fine")
        expect(await tap).toBe("tap")
        expect(count("end tap")).toBe(1)
        expect(loader.openCount).toBe(1)
    })

    it("closed meanwhile: all of its calls end, none is done again", async () => {
        await open()
        const slow = kindOf(behind("slow", 5000))
        await pause(50)
        const running = kindOf(urgent("running", 5000))
        const waiting = kindOf(urgent("waiting", 20))
        await pause(50)
        await loader.closeAll()
        expect(await Promise.all([slow, running, waiting])).toEqual(["closed", "closed", "closed"])
        expect(loader.openCount).toBe(0)
        expect(count("start waiting")).toBe(0)
        expect(joined).toBe(0)
    })

    it("changed settings open a new sandbox while one is in the background", async () => {
        await open()
        const slow = kindOf(behind("slow", 5000))
        await pause(50)
        const start = performance.now()
        expect(await urgent("tap", 20, { quality: "1080p" })).toBe("tap")
        expect(performance.now() - start).toBeLessThan(1000)
        expect(await slow).toBe("closed")
        expect(loader.openCount).toBe(1)
    })
})
