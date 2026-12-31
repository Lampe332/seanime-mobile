// geschrieben nach: keine Vorlage; die eigene Reihenfolge der Sandbox-Läufe (sandbox/node-engine.ts, modules/core-sandbox/cpp/SandboxCore.cpp)

/*
 * The engine runs one script after the other, the waiting for the network included, so a call the user waits for stood
 * behind whatever the extension was still looking up in the background. Calls that may be looked up in the background (an
 * `Errand`) therefore share a run: the script inside keeps asking the app for the next call (`next`) and starts it
 * beside the ones still waiting. The app alone decides, in one step, whether a call joins the run or the run ends, so
 * none is lost or run twice at the end of one.
 */

import { type SandboxLimits, DEFAULT_SANDBOX_LIMITS, EngineFailure, SandboxError, sandboxErrorFrom } from "../sandbox/sandbox"

/** A call that may be in the background: others do not wait for it while `behind` is true */
export type Errand = {
    behind: boolean
    /** Asked right before the call starts: false = nobody needs it any more, it fails unstarted */
    wanted?: () => boolean
    /** Set by the run; to be called after `behind` became true */
    onBehind?: () => void
}

export type Settle = (index: number, result: PromiseSettledResult<unknown>) => void

/** Inside: `__callEach` tells every result by itself, `__serve` is the shared run */
export const SHARED_RUN_SCRIPT = `
globalThis.__callEach = async function (path, round, lists) {
    const names = path.split(".")
    const method = names.pop()
    await Promise.all(lists.map(async (args, index) => {
        try {
            const owner = names.reduce((value, name) => value[name], globalThis)
            await host.ask("settled", { round, index, value: await owner[method](...args) })
        }
        catch (error) {
            // out of memory can leave QuickJS without the memory for an error object
            const text = error === null || error === undefined ? "InternalError: out of memory"
                : error.message !== undefined ? (error.name || "Error") + ": " + error.message : String(error)
            await host.ask("settled", { round, index, error: text })
        }
    }))
}
globalThis.__serve = async function (run) {
    const calls = []
    let fail
    const broken = new Promise((_, reject) => { fail = reject })
    for (;;) {
        const next = await Promise.race([host.ask("next", run), broken])
        if (!next) break
        const call = __callEach(next.path, next.round, next.lists)
        call.catch(fail)
        calls.push(call)
    }
    await Promise.all(calls)
}
`

type Job = {
    round: number
    path: string
    lists: unknown[][]
    settle: Settle
    errand?: Errand
    left: Set<number>
    started: boolean
    resolve: () => void
    reject: (error: unknown) => void
}

type Question = { path: string, round: number, lists: unknown[][] }

type Run = {
    id: number
    /** Not settled yet, in the order they came */
    jobs: Job[]
    /** When the engine reached it */
    began?: number
    /** The script waits for its next call */
    answer?: (next: Question | null) => void
    /** Its end; rejected with "closed" when it was cut off */
    over: Promise<void>
}

export type SharedRuns = {
    /** The host functions `next` and `settled` */
    next: (id: unknown) => Promise<Question | null>
    settled: (payload: unknown) => null
    /** Puts the call into a run that still takes calls; undefined when there is none and it is no errand */
    call: (path: string, lists: unknown[][], settle: Settle, errand?: Errand) => Promise<void> | undefined
    /** The end of a run that takes no more calls: one of its own must not start when that run's time closes the sandbox */
    ending: () => Promise<void> | undefined
    /** The calls of a plain run of `__callEach`: gives its round and the end of it */
    round: (settle: Settle) => { round: number, end: () => void }
}

export function sharedRuns({ limits, now, start, close }: {
    limits?: Partial<SandboxLimits>
    now: () => number
    /** Runs `__serve(id)` */
    start: (id: number) => Promise<unknown>
    /** Closes the sandbox: a call ran out of memory */
    close: () => Promise<void>
}): SharedRuns {
    // what a late call has left of the run's time: two thirds of it
    const intakeMs = (limits?.timeMs ?? DEFAULT_SANDBOX_LIMITS.timeMs) / 3
    const runs = new Map<number, Run>()
    const rounds = new Map<number, (index: number, value: unknown, error: string | undefined) => void>()
    let last = 0

    function finish(run: Run, job: Job) {
        run.jobs = run.jobs.filter(other => other !== job)
        rounds.delete(job.round)
        if (job.errand) job.errand.onBehind = undefined
    }

    /** Answers the script's question when there is something to say: the next call, or that the run is over */
    function serve(run: Run) {
        if (!run.answer) return
        for (const job of run.jobs) {
            if (job.started || job.errand?.wanted?.() !== false) continue
            finish(run, job)
            job.reject(new SandboxError("thrown", "no longer wanted"))
        }
        // calls somebody waits for stay one after the other
        const taken = run.jobs.some(job => job.started && !job.errand?.behind)
        const waiting = run.jobs.filter(job => !job.started)
        const job = (taken ? undefined : waiting.find(item => !item.errand?.behind)) ?? waiting.find(item => item.errand?.behind)
        if (!job && run.jobs.length > 0) return
        const { answer } = run
        run.answer = undefined
        if (job) {
            job.started = true
            answer({ path: job.path, round: job.round, lists: job.lists })
            return
        }
        runs.delete(run.id)
        answer(null)
    }

    function open(): Run {
        const run: Run = { id: ++last, jobs: [], over: Promise.resolve() }
        runs.set(run.id, run)
        const over = (error: SandboxError) => {
            runs.delete(run.id)
            run.answer?.(null)
            for (const job of [...run.jobs]) {
                finish(run, job)
                // "closed" = by another call's failure: the loader asks once more (loader.ts)
                const own = job.errand?.behind || (job.started && error.kind === "time")
                job.reject(own ? error : new SandboxError("closed", `the run it shared ended: ${error.message}`))
            }
        }
        run.over = start(run.id).then(() => over(new SandboxError("closed", "the run is over")), error => {
            const failure = sandboxErrorFrom(error)
            over(failure)
            throw new SandboxError("closed", `the run before it ended: ${failure.message}`)
        })
        run.over.catch(() => undefined)
        return run
    }

    return {
        next: id => {
            const run = runs.get(Number(id))
            if (!run) return Promise.resolve(null)
            run.began ??= now()
            const question = new Promise<Question | null>(resolve => {
                run.answer = resolve
            })
            serve(run)
            return question
        },
        settled: payload => {
            const { round, index, value = null, error } = payload as { round: number, index: number, value?: unknown, error?: string }
            rounds.get(round)?.(index, value, error)
            return null
        },
        call: (path, lists, settle, errand) => {
            let run = [...runs.values()].find(({ began }) => began === undefined || now() - began < intakeMs)
            if (!run && !errand) return undefined
            if (lists.length === 0) return Promise.resolve()
            run ??= open()
            const into = run
            return new Promise<void>((resolve, reject) => {
                const job: Job = { round: ++last, path, lists, settle, errand, left: new Set(lists.keys()), started: false, resolve, reject }
                into.jobs.push(job)
                rounds.set(job.round, (index, value, text) => {
                    const failure = text === undefined ? null : sandboxErrorFrom(new EngineFailure("error", text))
                    // as after a plain call: an engine without memory is not used again
                    if (failure?.kind === "memory") {
                        finish(into, job)
                        reject(failure)
                        void close().catch(() => undefined)
                        return
                    }
                    job.left.delete(index)
                    settle(index, failure ? { status: "rejected", reason: failure } : { status: "fulfilled", value })
                    if (job.left.size > 0) return
                    finish(into, job)
                    resolve()
                    serve(into)
                })
                if (errand) errand.onBehind = () => serve(into)
                serve(into)
            })
        },
        ending: () => runs.values().next().value?.over,
        round: settle => {
            const round = ++last
            rounds.set(round, (index, value, error) => settle(index, error === undefined
                ? { status: "fulfilled", value } : { status: "rejected", reason: new SandboxError("thrown", error) }))
            return { round, end: () => void rounds.delete(round) }
        },
    }
}
