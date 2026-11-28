// geschrieben nach: Plan Tracking-Dienste (Lauf L1), Kern ohne Trakt

import { CoreError } from "../errors"
import type { CoreEnvironment } from "../registry"
import { adapterOf, SLOW_DOWN_MS, trackerAvailable, waitFor } from "./config"
import { sendTrackerQueue } from "./queue"
import { keepSession, saveAccount, trackerOverview, trackerServiceOf } from "./store"
import type { DeviceCheck, DeviceCode, TrackerAdapter, TrackerEnvironment, TrackerOverview, TrackerServiceId, TrackerSession } from "./types"

/* The device code sign-in: the app shows a code, the person enters it on the service's page, the core asks until it is done. */

export type DeviceStep = { state: "waiting", nextCheckInMs: number } | { state: "done", session: TrackerSession } | { state: "expired" } | { state: "denied" } | { state: "cancelled" }

export class DeviceFlow {
    readonly adapter: TrackerAdapter
    private readonly environment: TrackerEnvironment
    private code: DeviceCode | null = null
    private expiresAt = 0
    private intervalMs = 5000
    private nextCheckAt = 0
    private cancelled = false
    private ended: DeviceStep | null = null

    constructor(adapter: TrackerAdapter, environment: TrackerEnvironment) {
        this.adapter = adapter
        this.environment = environment
    }

    async start(): Promise<DeviceCode> {
        const code = await this.adapter.requestCode(this.environment)
        const now = this.environment.now()
        this.code = code
        this.expiresAt = now + code.expiresIn * 1000
        this.intervalMs = Math.max(1, code.interval) * 1000
        this.nextCheckAt = now + this.intervalMs
        return code
    }

    cancel() {
        this.cancelled = true
    }

    /** asks the service only once its interval is over */
    async step(): Promise<DeviceStep> {
        if (this.ended) return this.ended
        if (this.cancelled) return this.end({ state: "cancelled" })
        if (!this.code) throw new CoreError("The sign-in has not started", 409)
        const now = this.environment.now()
        if (now >= this.expiresAt) return this.end({ state: "expired" })
        if (now < this.nextCheckAt) return { state: "waiting", nextCheckInMs: this.nextCheckAt - now }
        const check = await this.adapter.checkCode(this.code.deviceCode, this.environment).catch((): DeviceCheck => ({ state: "pending" }))
        if (this.cancelled) return this.end({ state: "cancelled" })
        if (check.state === "done") return this.end({ state: "done", session: check.session })
        if (check.state === "expired" || check.state === "denied") return this.end({ state: check.state })
        if (check.state === "slow_down") this.intervalMs += SLOW_DOWN_MS
        const after = this.environment.now()
        this.nextCheckAt = after + this.intervalMs
        return { state: "waiting", nextCheckInMs: this.intervalMs }
    }

    private end(step: DeviceStep): DeviceStep {
        this.ended = step
        return step
    }
}

export async function runDeviceFlow(flow: DeviceFlow, environment: CoreEnvironment): Promise<Exclude<DeviceStep, { state: "waiting" }>> {
    for (;;) {
        const step = await flow.step()
        if (step.state !== "waiting") return step
        await waitFor(step.nextCheckInMs, environment)
    }
}

/** never holds the device code, which stays in the core */
export type TrackerDeviceStart = { userCode: string, verificationUrl: string, expiresIn: number, interval: number }

export type TrackerDevicePoll = { state: "waiting" | "expired" | "denied" | "cancelled" } | { state: "connected", overview: TrackerOverview }

const flows = new Map<TrackerServiceId, DeviceFlow>()

export function forgetTrackerFlows() {
    for (const flow of flows.values()) flow.cancel()
    flows.clear()
}

export async function startTrackerDevice(value: unknown, environment: CoreEnvironment): Promise<TrackerDeviceStart> {
    const service = trackerServiceOf(value)
    const adapter = adapterOf(service)
    if (!adapter || !trackerAvailable(service)) throw new CoreError("This service is not available in this build", 409)
    flows.get(service)?.cancel()
    flows.delete(service)
    const flow = new DeviceFlow(adapter, environment)
    let code: DeviceCode
    try {
        code = await flow.start()
    } catch (error) {
        console.log(`[Core] info tracker: ${service} sign-in could not start: ${error instanceof Error ? error.message : String(error)}`)
        throw new CoreError("The service could not be reached", 502)
    }
    flows.set(service, flow)
    console.log(`[Core] info tracker: ${service} sign-in started`)
    return { userCode: code.userCode, verificationUrl: code.verificationUrl, expiresIn: code.expiresIn, interval: code.interval }
}

export async function pollTrackerDevice(value: unknown, environment: CoreEnvironment): Promise<TrackerDevicePoll> {
    const service = trackerServiceOf(value)
    const flow = flows.get(service)
    if (!flow) throw new CoreError("No sign-in is waiting. Start again", 410)
    const step = await flow.step()
    if (step.state === "waiting") return { state: "waiting" }
    flows.delete(service)
    if (step.state !== "done") {
        console.log(`[Core] info tracker: ${service} sign-in ${step.state}`)
        return { state: step.state }
    }
    await keepSession(service, step.session, environment)
    const username = await flow.adapter.username(step.session, environment).catch(() => null)
    await saveAccount(service, username, environment)
    console.log(`[Core] info tracker: ${service} connected`)
    // what waited while signed out goes now (plan §4)
    void sendTrackerQueue(service, environment)
    return { state: "connected", overview: await trackerOverview(environment) }
}

export async function cancelTrackerDevice(value: unknown, environment: CoreEnvironment): Promise<TrackerOverview> {
    const service = trackerServiceOf(value)
    flows.get(service)?.cancel()
    flows.delete(service)
    return trackerOverview(environment)
}
