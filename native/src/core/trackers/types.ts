// geschrieben nach: Plan Tracking-Dienste (Lauf L1), Kern ohne Trakt

import type { CoreEnvironment } from "../registry"

/* The words shared by every tracking service; the services themselves only fill a TrackerAdapter. */

export const TRACKER_SERVICES = ["trakt", "simkl", "mdblist"] as const

export type TrackerServiceId = (typeof TRACKER_SERVICES)[number]

export function isTrackerService(value: unknown): value is TrackerServiceId {
    return typeof value === "string" && (TRACKER_SERVICES as readonly string[]).includes(value)
}

export type TrackerQueueKind = "history" | "rating" | "watchlist"

/** A sign-in as kept in the secret store; an MDBList key is a session without refresh */
export type TrackerSession = { access: string, refresh: string | null, expiresAt: number | null }

export type DeviceCode = { deviceCode: string, userCode: string, verificationUrl: string, expiresIn: number, interval: number }

export type DeviceCheck = { state: "pending" } | { state: "slow_down" } | { state: "expired" } | { state: "denied" } | { state: "done", session: TrackerSession }

/** status 0 is a network error */
export type SendAnswer = { status: number, retryAfterSeconds?: number }

export type TrackerEntry = { id: number, kind: TrackerQueueKind, item: string, payload: unknown, tries: number }

export type TrackerEnvironment = Pick<CoreEnvironment, "fetch" | "now" | "appBuild">

export type TrackerAdapter = {
    service: TrackerServiceId
    /** entries per request, 1 when left out */
    batchSize?: number
    requestCode: (environment: TrackerEnvironment) => Promise<DeviceCode>
    checkCode: (deviceCode: string, environment: TrackerEnvironment) => Promise<DeviceCheck>
    refresh: (session: TrackerSession, environment: TrackerEnvironment) => Promise<TrackerSession | null>
    send: (entries: TrackerEntry[], session: TrackerSession, environment: TrackerEnvironment) => Promise<SendAnswer>
    username: (session: TrackerSession, environment: TrackerEnvironment) => Promise<string | null>
}

export type TrackerServiceStatus = {
    service: TrackerServiceId
    available: boolean
    connected: boolean
    /** an account is kept but its sign-in ended */
    signedOut: boolean
    username: string | null
    sendAuto: boolean
    sendManual: boolean
    waiting: number
    gaveUp: number
}

export type TrackerOverview = { services: TrackerServiceStatus[] }
