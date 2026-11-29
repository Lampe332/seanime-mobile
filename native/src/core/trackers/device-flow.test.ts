import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import type { CoreEnvironment } from "../registry"

import { forgetTrackerAdapters, registerTrackerAdapter, TRACKER_SECRETS } from "./config"
import { DeviceFlow, forgetTrackerFlows, pollTrackerDevice, runDeviceFlow, startTrackerDevice } from "./device-flow"
import { trackerStatus } from "./store"
import type { DeviceCheck, DeviceCode, TrackerAdapter } from "./types"

let clock = 1_000_000
let database: Promise<CoreDatabase> | null = null
const secrets = new Map<string, string>()
const environment = {
    fetch: (() => Promise.reject(new Error("no network in this test"))) as never,
    secret: async (name: string) => secrets.get(name) ?? null,
    keepSecret: async (name: string, value: string | null) => {
        if (value === null) secrets.delete(name)
        else secrets.set(name, value)
    },
    database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => clock),
    now: () => clock,
    sleep: async (ms: number) => {
        clock += Math.max(0, ms)
    },
} as unknown as CoreEnvironment

/* The device flow with a service that answers each check as the test says; the clock moves when the flow sleeps. */

const session = { access: "a1", refresh: "r1", expiresAt: null }

function serviceChecking(checks: DeviceCheck[], code: Partial<DeviceCode> = {}) {
    const asked: number[] = []
    const adapter: TrackerAdapter = {
        service: "simkl",
        requestCode: async () => ({ deviceCode: "device-secret", userCode: "AB12CD", verificationUrl: "https://example.test/pin", expiresIn: 900, interval: 5, ...code }),
        checkCode: async () => {
            asked.push(clock)
            return checks.shift() ?? { state: "pending" }
        },
        refresh: async () => null,
        send: async () => ({ status: 200 }),
        username: async () => "tester",
    }
    return { adapter, asked }
}

describe("device flow", () => {
    beforeEach(() => {
        forgetDatabases()
        database = null
        secrets.clear()
        clock = 1_000_000
        vi.spyOn(console, "log").mockImplementation(() => undefined)
    })
    afterEach(() => {
        forgetTrackerAdapters()
        forgetTrackerFlows()
        vi.unstubAllEnvs()
        vi.restoreAllMocks()
    })

    it("waits while pending and ends with the sign-in", async () => {
        const { adapter, asked } = serviceChecking([{ state: "pending" }, { state: "pending" }, { state: "done", session }])
        const flow = new DeviceFlow(adapter, environment)
        await flow.start()
        expect(await runDeviceFlow(flow, environment)).toEqual({ state: "done", session })
        expect(asked.map(at => at - 1_000_000)).toEqual([5000, 10000, 15000])
    })

    it("asks 5 s less often after slow_down", async () => {
        const { adapter, asked } = serviceChecking([{ state: "slow_down" }, { state: "pending" }, { state: "done", session }])
        const flow = new DeviceFlow(adapter, environment)
        await flow.start()
        expect((await runDeviceFlow(flow, environment)).state).toBe("done")
        expect(asked.map(at => at - 1_000_000)).toEqual([5000, 15000, 25000])
    })

    it("ends as expired when the code runs out, and when the service says so", async () => {
        const ran = serviceChecking([], { expiresIn: 12 })
        const flow = new DeviceFlow(ran.adapter, environment)
        await flow.start()
        expect(await runDeviceFlow(flow, environment)).toEqual({ state: "expired" })
        expect(ran.asked).toHaveLength(2)
        const told = serviceChecking([{ state: "expired" }])
        const second = new DeviceFlow(told.adapter, environment)
        await second.start()
        expect(await runDeviceFlow(second, environment)).toEqual({ state: "expired" })
        expect(told.asked).toHaveLength(1)
    })

    it("stops at once when cancelled", async () => {
        const { adapter, asked } = serviceChecking([{ state: "done", session }])
        const flow = new DeviceFlow(adapter, environment)
        await flow.start()
        expect((await flow.step()).state).toBe("waiting")
        flow.cancel()
        expect(await runDeviceFlow(flow, environment)).toEqual({ state: "cancelled" })
        expect(asked).toEqual([])
    })

    it("keeps the sign-in and the account through the routes, never answering the device code", async () => {
        vi.stubEnv("EXPO_PUBLIC_SIMKL_CLIENT_ID", "test-client")
        const { adapter } = serviceChecking([{ state: "pending" }, { state: "done", session }])
        registerTrackerAdapter(adapter)
        const started = await startTrackerDevice("simkl", environment)
        expect(started).toEqual({ userCode: "AB12CD", verificationUrl: "https://example.test/pin", expiresIn: 900, interval: 5 })
        expect(JSON.stringify(started)).not.toContain("device-secret")
        expect(await pollTrackerDevice("simkl", environment)).toEqual({ state: "waiting" })
        clock += 5000
        expect(await pollTrackerDevice("simkl", environment)).toEqual({ state: "waiting" })
        clock += 5000
        expect((await pollTrackerDevice("simkl", environment)).state).toBe("connected")
        expect(JSON.parse(secrets.get(TRACKER_SECRETS.simkl) ?? "null")).toEqual(session)
        expect(await trackerStatus("simkl", environment)).toMatchObject({ available: true, connected: true, username: "tester" })
        await expect(pollTrackerDevice("simkl", environment)).rejects.toThrow("Start again")
    })

    it("cannot start without a client id", async () => {
        vi.stubEnv("EXPO_PUBLIC_SIMKL_CLIENT_ID", "")
        registerTrackerAdapter(serviceChecking([]).adapter)
        await expect(startTrackerDevice("simkl", environment)).rejects.toThrow("not available")
        expect((await trackerStatus("simkl", environment)).available).toBe(false)
        await expect(startTrackerDevice("letterboxd" as never, environment)).rejects.toThrow("Unknown")
    })
})
