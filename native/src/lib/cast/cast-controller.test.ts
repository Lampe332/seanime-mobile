import { beforeEach, describe, expect, it, vi } from "vitest"
import type { CastEvent } from "./cast-state"

// The controller talks to react-native-google-cast and the Go server; both are replaced so the session logic runs in Node.
const google = vi.hoisted(() => ({
    devices: [{ deviceId: "tv1", friendlyName: "Living room", ipAddress: "/192.168.1.20" }],
    session: null as null | Record<string, unknown>,
    sessionStarted: null as null | ((session: unknown) => void),
    // the TV answers the selection only when the test says so
    slow: false,
    loads: 0,
    ended: 0,
    // a load the TV has not answered yet
    loading: null as null | Promise<void>,
}))
const server = vi.hoisted(() => ({ calls: [] as string[], start: Promise.resolve() as Promise<void>, taken: true }))

vi.mock("react-native", () => ({ Platform: { OS: "android" } }))
vi.mock("@/api/client/requests", () => ({
    buildSeaQuery: async ({ endpoint }: { endpoint: string }) => {
        server.calls.push(endpoint)
        if (endpoint.endsWith("/dlna-cast/start")) {
            await server.start
            return server.taken
        }
        return endpoint.endsWith("/forward") ? "http://192.168.1.5:40000/abc" : true
    },
}))
vi.mock("react-native-google-cast", () => {
    const sub = { remove: () => undefined }
    return {
        MediaStreamType: { BUFFERED: "buffered" },
        default: {
            getDiscoveryManager: () => ({
                onDevicesUpdated: () => sub,
                startDiscovery: async () => undefined,
                getDevices: async () => google.devices,
            }),
            getSessionManager: () => ({
                onSessionStarted: (handler: (session: unknown) => void) => {
                    google.sessionStarted = handler
                    return {
                        remove: () => {
                            if (google.sessionStarted === handler) google.sessionStarted = null
                        },
                    }
                },
                onSessionStartFailed: () => sub,
                startSession: async () => {
                    google.session = {
                        client: {
                            loadMedia: async () => {
                                google.loads++
                                await google.loading
                            },
                            onMediaStatusUpdated: () => sub,
                            getMediaStatus: async () => ({ playerState: "playing", streamPosition: 754, mediaInfo: { streamDuration: 1440 } }),
                            getStreamPosition: async () => 754,
                            stop: async () => undefined,
                        },
                        getVolume: async () => 0.5,
                    }
                    if (!google.slow) queueMicrotask(() => google.sessionStarted?.(google.session))
                },
                getCurrentCastSession: async () => google.session,
                endCurrentSession: async () => {
                    google.session = null
                    google.ended++
                },
            }),
        },
    }
})

const { castController } = await import("./cast-controller")

async function startGoogleCast(events: CastEvent[]) {
    castController.subscribe(event => events.push(event))
    castController.discover()
    await new Promise(resolve => setTimeout(resolve, 3100))
    await castController.start("cast:tv1", "http://127.0.0.1:8080/api/v1/directstream/stream?id=a", "Dr. STONE · Episode 3", 60_000, "")
}

describe("cast controller (Google Cast)", () => {
    beforeEach(() => {
        server.calls = []
    })

    it("notices a session that ended outside the app and leaves the phone paused where the TV was", async () => {
        const events: CastEvent[] = []
        await startGoogleCast(events)
        expect(events.at(-1)).toMatchObject({ state: "started", kind: "googlecast" })
        expect(castController.casting).toBe(true)

        await castController.status()
        expect(events.at(-1)).toMatchObject({ state: "status", positionMs: 754_000 })

        // the system's cast notification ends the session
        google.session = null
        await castController.status()
        expect(events.at(-1)).toEqual({ state: "stopped", positionMs: 754_000, resume: false })
        expect(castController.casting).toBe(false)
        expect(server.calls).toContain("/api/v1/dlna-cast/forward-close")

        // later polls do nothing more
        const count = events.length
        await castController.status()
        expect(events.slice(count)).toEqual([{ state: "idle" }])
    }, 10_000)
})

describe("giving up while connecting", () => {
    beforeEach(() => {
        server.calls = []
        google.slow = false
        google.loads = 0
        google.ended = 0
    })

    it("ends a Google Cast session that starts after the cancel, and the next try works", async () => {
        const events: CastEvent[] = []
        google.slow = true
        const starting = startGoogleCast(events)
        for (let i = 0; i < 400 && !google.sessionStarted; i++) await new Promise(resolve => setTimeout(resolve, 10))
        expect(events.at(-1)).toMatchObject({ state: "connecting" })
        const cancelling = castController.cancel()
        expect(events.at(-1)).toEqual({ state: "idle" })
        expect(castController.casting).toBe(false)
        await Promise.all([starting, cancelling])
        expect(server.calls.at(-1)).toBe("/api/v1/dlna-cast/forward-close")
        // the TV was slow: its session starts only now
        const ended = google.ended
        google.sessionStarted?.({})
        expect(google.ended).toBe(ended + 1)
        expect(google.loads).toBe(0)
        expect(events.at(-1)).toEqual({ state: "idle" })
        expect(events.some(event => event.state === "started" || event.state === "error")).toBe(false)

        google.slow = false
        await castController.start("cast:tv1", "http://127.0.0.1:8080/x", "Episode 1", 0, "")
        expect(events.at(-1)).toMatchObject({ state: "started", kind: "googlecast" })
        await castController.stop(false)
    }, 10_000)

    it("stays connecting while the next episode loads, whatever a poll answers", async () => {
        const events: CastEvent[] = []
        await startGoogleCast(events)
        let loaded = () => {}
        google.loading = new Promise(resolve => {
            loaded = resolve
        })
        const ended = google.ended
        const before = events.length
        const loading = castController.load("http://127.0.0.1:8080/y", "Episode 2", 0, "")
        for (let i = 0; i < 100 && google.loads < 2; i++) await new Promise(resolve => setTimeout(resolve, 5))
        expect(google.loads).toBe(2)
        await castController.status()
        expect(events.slice(before).map(event => event.state)).toEqual(["connecting"])
        loaded()
        await loading
        google.loading = null
        expect(events.slice(before).map(event => event.state)).toEqual(["connecting", "started", "status"])
        expect(google.ended).toBe(ended)
        await castController.stop(false)
    }, 10_000)

    it("cancels a DLNA start in the core and tells no error", async () => {
        const events: CastEvent[] = []
        castController.subscribe(event => events.push(event))
        castController.onDlnaEvent({ state: "devices", devices: [{ id: "uuid:tv-1", name: "Test TV", kind: "dlna" }] } as never)
        let refuse = (_error: Error) => {}
        server.start = new Promise((_resolve, reject) => {
            refuse = reject
        })
        const starting = castController.start("uuid:tv-1", "http://127.0.0.1:8080/x", "Episode 1", 0, "")
        await new Promise(resolve => setTimeout(resolve, 0))
        castController.onDlnaEvent({ state: "connecting", device: "Test TV", kind: "dlna" } as never)
        expect(castController.casting).toBe(true)
        await castController.cancel()
        refuse(new Error("cancelled"))
        await starting
        expect(server.calls).toEqual(["/api/v1/dlna-cast/start", "/api/v1/dlna-cast/stop"])
        expect(events.at(-1)).toEqual({ state: "idle" })
        expect(events.some(event => event.state === "error")).toBe(false)
        expect(castController.casting).toBe(false)
    })
})

describe("from a DLNA TV to a Google Cast TV", () => {
    beforeEach(() => {
        server.calls = []
        server.start = Promise.resolve()
        server.taken = true
        google.slow = false
        google.ended = 0
        castController.onDlnaEvent({ state: "devices", devices: [{ id: "uuid:tv-1", name: "Test TV", kind: "dlna" }] } as never)
    })

    it("stops the DLNA TV first, and its late stop does not end the new session", async () => {
        const events: CastEvent[] = []
        castController.subscribe(event => events.push(event))
        await castController.start("uuid:tv-1", "http://127.0.0.1:8080/x", "Episode 1", 0, "")
        castController.onDlnaEvent({ state: "started", device: "Test TV", kind: "dlna" } as never)
        google.slow = true
        const starting = castController.start("cast:tv1", "http://127.0.0.1:8080/x", "Episode 1", 0, "")
        for (let i = 0; i < 100 && !google.sessionStarted; i++) await new Promise(resolve => setTimeout(resolve, 5))
        expect(server.calls).toEqual(["/api/v1/dlna-cast/start", "/api/v1/dlna-cast/stop", "/api/v1/dlna-cast/forward"])
        castController.onDlnaEvent({ state: "stopped", positionMs: 5000, resume: false } as never)
        expect(events.at(-1)).toMatchObject({ state: "connecting", kind: "googlecast" })
        google.sessionStarted?.(google.session)
        await starting
        castController.onDlnaEvent({ state: "stopped", positionMs: 5000, resume: false } as never)
        expect(events.at(-1)).toMatchObject({ state: "started", kind: "googlecast" })
        await castController.stop(false)
        expect(castController.casting).toBe(false)
    })

    it("a DLNA start the TV refused leaves nothing casting", async () => {
        server.taken = false
        const starting = castController.start("uuid:tv-1", "http://127.0.0.1:8080/x", "Episode 1", 0, "")
        castController.onDlnaEvent({ state: "connecting", device: "Test TV", kind: "dlna" } as never)
        castController.onDlnaEvent({ state: "error", code: "rejected" } as never)
        await starting
        expect(castController.casting).toBe(false)
    })

    it("ends a Google Cast session that starts only after the time was up", async () => {
        const events: CastEvent[] = []
        castController.subscribe(event => events.push(event))
        google.slow = true
        vi.useFakeTimers()
        try {
            const starting = castController.start("cast:tv1", "http://127.0.0.1:8080/x", "Episode 1", 0, "")
            await vi.advanceTimersByTimeAsync(50_000)
            await starting
            expect(events.at(-1)).toEqual({ state: "error", code: "no-answer" })
            const ended = google.ended
            google.sessionStarted?.({})
            expect(google.ended).toBe(ended + 1)
        }
        finally {
            vi.useRealTimers()
        }
    })
})
