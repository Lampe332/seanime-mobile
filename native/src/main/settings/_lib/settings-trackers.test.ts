import type { TrackerOverview, TrackerServiceStatus } from "@/api/hooks/trackers.hooks"
import { devicePollMs, deviceFailureOf, shownTrackers, trackerRowState, trackerSwitchesShown } from "@/main/settings/_lib/settings-trackers"
import { describe, expect, it } from "vitest"

const status = (patch: Partial<TrackerServiceStatus>): TrackerServiceStatus => ({
    service: "simkl", available: true, connected: false, signedOut: false, username: null, sendAuto: false, sendManual: false, waiting: 0, gaveUp: 0, ...patch,
})

describe("settings trackers", () => {
    it("shows SIMKL and MDBList in that order and never Trakt", () => {
        const overview = { services: [status({ service: "mdblist" }), { ...status({}), service: "trakt" }, status({})] } as unknown as TrackerOverview
        expect(shownTrackers(overview).map(row => row.service)).toEqual(["simkl", "mdblist"])
    })

    it("calls a service without adapter not available, also before the core answered", () => {
        expect(trackerRowState(status({ available: false }))).toBe("unavailable")
        expect(shownTrackers(undefined).map(trackerRowState)).toEqual(["unavailable", "unavailable"])
        expect(trackerSwitchesShown(status({ available: false }))).toBe(false)
    })

    it("keeps both switches off by default", () => {
        for (const row of shownTrackers({ services: [] })) {
            expect(row.sendAuto).toBe(false)
            expect(row.sendManual).toBe(false)
        }
    })

    it("tells connected, signed out and not connected apart", () => {
        expect(trackerRowState(status({ connected: true }))).toBe("connected")
        expect(trackerRowState(status({ signedOut: true }))).toBe("signedOut")
        expect(trackerRowState(status({}))).toBe("notConnected")
        expect(trackerSwitchesShown(status({ signedOut: true }))).toBe(true)
        expect(trackerSwitchesShown(status({}))).toBe(false)
    })

    it("checks the code at the service's pace and reads the core's failures", () => {
        expect(devicePollMs(5)).toBe(5000)
        expect(devicePollMs(0)).toBe(2000)
        expect(deviceFailureOf({ response: { status: 409 } })).toBe("unavailable")
        expect(deviceFailureOf({ response: { status: 410 } })).toBe("expired")
        expect(deviceFailureOf(new Error("offline"))).toBe("unreachable")
    })
})
