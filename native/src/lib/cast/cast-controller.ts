import { buildSeaQuery } from "@/api/client/requests"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { CurrentCast } from "@/api/types"
import type { DlnaCastDevice, DlnaCastEvent } from "@/api/hooks/dlna-cast.helpers"
import { serverAuthTokenAtom } from "@/state/server-status.atoms"
import { isAxiosError } from "axios"
import { getDefaultStore } from "jotai"
import { Platform } from "react-native"
import GoogleCast, { type CastSession, type Device, MediaStreamType } from "react-native-google-cast"
import { CastDevice, CastErrorCode, CastEvent, CastKind, GOOGLE_PREFIX, googleStatus, mergeDevices } from "./cast-state"

/*
 * The cast session behind the player's cast panel: finds TVs over DLNA (Go server,
 * /api/v1/dlna-cast) and Google Cast (react-native-google-cast, Google's default receiver), starts, controls and ends
 * casting, and reports one stream of events. Google Cast receivers get the stream through the Go forwarder too
 * (/dlna-cast/forward), since the server itself only listens on 127.0.0.1.
 */

// LG answers Play only once the video is open; Google Cast gets the same time to start a session
const CONNECT_TIMEOUT_MS = 50_000
const DISCOVER_MS = 3000

type Listener = (event: CastEvent) => void

type GoogleSession = { device: Device, name: string, title: string, artworkUrl: string }

/** A video on its way to a TV; `aborted` rejects at a cancel, `done`: nothing of it is under way any more */
type Connecting = { google: boolean, abort: () => void, aborted: Promise<never>, done: Promise<void> }

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

function password() {
    return getDefaultStore().get(serverAuthTokenAtom)
}

async function dlna<T>(endpoint: { endpoint: string, methods: readonly string[] }, data?: unknown): Promise<T | undefined> {
    return buildSeaQuery<T>({ endpoint: endpoint.endpoint, method: endpoint.methods[0] as "POST", data, password: password() })
}

/** The forward's error code from the server's answer ("invalid-stream", "no-wifi"). */
function forwardCode(error: unknown): CastErrorCode {
    const code = isAxiosError(error) ? (error.response?.data as { error?: string } | undefined)?.error : undefined
    return code === "invalid-stream" ? "invalid-stream" : "no-wifi"
}

class CastController {
    private listeners = new Set<Listener>()
    private dlnaDevices: DlnaCastDevice[] = []
    private googleDevices: Device[] = []
    private google: GoogleSession | null = null
    // where the Google Cast TV was at the last status, for an end the app did not start
    private lastPositionMs = 0
    private dlnaActive: { device: string, kind: CastKind } | null = null
    // Cast routes vanish once nobody scans, and selecting a vanished one does nothing: the scan runs until a session starts
    private scan: { remove(): void } | null = null
    private statusSub: { remove(): void } | null = null
    private pendingDiscover: { dlna?: DlnaCastDevice[], google?: Device[] } | null = null

    private connecting: Connecting | null = null
    // a cancelled Google Cast session ends; the next one starts only then
    private ending: Promise<void> = Promise.resolve()
    // ends a Google Cast session that starts although it was cancelled
    private late: { remove(): void } | null = null

    subscribe(listener: Listener) {
        this.listeners.add(listener)
        return () => {
            this.listeners.delete(listener)
        }
    }

    private emit(event: CastEvent) {
        if (event.state === "started" || event.state === "connecting") {
            if (event.kind !== "googlecast") this.dlnaActive = { device: event.device, kind: event.kind }
        }
        if (event.state === "started") this.connecting = null
        if (event.state === "stopped" || event.state === "idle") this.dlnaActive = null
        this.listeners.forEach(listener => listener(event))
    }

    private fail(code: CastErrorCode, positionMs?: number) {
        this.emit(positionMs === undefined ? { state: "error", code } : { state: "error", code, positionMs })
    }

    /** True while a TV plays (no picture-in-picture while casting). */
    get casting(): boolean {
        return this.google !== null || this.dlnaActive !== null
    }

    /** DLNA events of the Go server (useCastEventsBridge forwards the "dlna-cast" WebSocket events). */
    onDlnaEvent(event: DlnaCastEvent) {
        if (event.state === "devices") {
            this.dlnaDevices = event.devices ?? []
            if (this.pendingDiscover) {
                this.pendingDiscover.dlna = this.dlnaDevices
                this.finishDiscover()
            }
            return
        }
        // the searching event is sent by discover() itself, once for both
        if (event.state === "searching") return
        // a DLNA session only reports while Google Cast is not in use: its late stop must not end the other TV's session
        if (this.google || this.connecting?.google) return
        if (event.state === "error") return this.fail(event.code, event.positionMs)
        this.emit(event as CastEvent)
    }

    private finishDiscover() {
        const pending = this.pendingDiscover
        if (!pending?.dlna || !pending.google) return
        this.pendingDiscover = null
        this.emit({ state: "devices", devices: mergeDevices(pending.dlna, pending.google) })
    }

    discover() {
        this.emit({ state: "searching" })
        const pending: { dlna?: DlnaCastDevice[], google?: Device[] } = {}
        this.pendingDiscover = pending
        // the Go search answers after 3 s as an event; without the WebSocket it never comes, so the list closes anyway
        setTimeout(() => {
            if (this.pendingDiscover !== pending) return
            pending.dlna ??= []
            pending.google ??= this.googleDevices
            this.finishDiscover()
        }, DISCOVER_MS * 3)
        dlna<boolean>(API_ENDPOINTS.DLNA_CAST.DlnaCastDiscover).catch(() => {
            if (this.pendingDiscover) {
                this.pendingDiscover.dlna = []
                this.finishDiscover()
            }
        })
        if (Platform.OS !== "android") {
            this.pendingDiscover.google = []
            return
        }
        try {
            const discovery = GoogleCast.getDiscoveryManager()
            this.scan?.remove()
            this.scan = discovery.onDevicesUpdated(devices => {
                this.googleDevices = devices
            })
            void discovery.startDiscovery().catch(() => undefined)
            setTimeout(() => {
                void discovery.getDevices().catch(() => [] as Device[]).then(devices => {
                    this.googleDevices = devices
                    if (this.pendingDiscover) {
                        this.pendingDiscover.google = devices
                        this.finishDiscover()
                    }
                })
            }, DISCOVER_MS)
        }
        catch {
            this.pendingDiscover.google = []
            this.finishDiscover()
        }
    }

    private endScan() {
        this.scan?.remove()
        this.scan = null
    }

    /**
     * Gives up connecting (the panel's "Cancel"): the listeners hear `idle` at once, no error follows, and nothing starts
     * on the TV any more. The found TVs stay listed. Without a TV being connected it only ends the scan.
     */
    async cancel(): Promise<void> {
        const mine = this.connecting
        if (!mine) return this.endScan()
        const ended = this.giveUp(mine)
        this.emit({ state: "idle" })
        await ended
    }

    /** The TV and the forwarder let go of a video on its way; `connect` ends by itself then */
    private giveUp(mine: Connecting): Promise<void> {
        this.connecting = null
        mine.abort()
        if (!mine.google) return dlna(API_ENDPOINTS.DLNA_CAST.DlnaCastStop, { resume: false }).then(() => undefined, () => undefined)
        this.google = null
        this.statusSub?.remove()
        this.statusSub = null
        this.ending = (async () => {
            await GoogleCast.getSessionManager().endCurrentSession(true).catch(() => undefined)
            // a forward asked for before the cancel is open only now
            await mine.done
            await dlna(API_ENDPOINTS.DLNA_CAST.DlnaCastForwardClose).catch(() => undefined)
        })()
        return this.ending
    }

    /** One video on its way to a TV: ends quietly once it was cancelled, or another one took its place */
    private async connect(google: boolean, work: (mine: Connecting) => Promise<void>) {
        if (this.connecting) void this.giveUp(this.connecting)
        let abort = () => {}
        let over = () => {}
        const mine: Connecting = {
            google,
            abort: () => abort(),
            aborted: new Promise<never>((_resolve, reject) => {
                abort = () => reject(new Cancelled())
            }),
            done: new Promise<void>(resolve => {
                over = resolve
            }),
        }
        mine.aborted.catch(() => undefined)
        this.connecting = mine
        try {
            await this.ending
            this.goOn(mine)
            await work(mine)
        }
        catch (error) {
            if (!(error instanceof Cancelled)) throw error
        }
        finally {
            if (this.connecting === mine) this.connecting = null
            over()
        }
    }

    /** After every wait on the way to the TV */
    private goOn(mine: Connecting) {
        if (this.connecting !== mine) throw new Cancelled()
    }

    async start(id: string, url: string, title: string, positionMs: number, artworkUrl: string) {
        const known = this.devices().find(device => device.id === id)
        if (!known) return this.fail("gone")
        await this.connect(known.kind === "googlecast", mine => this.startOn(mine, known, url, title, positionMs, artworkUrl))
    }

    private async startOn(mine: Connecting, known: CastDevice, url: string, title: string, positionMs: number, artworkUrl: string) {
        const id = known.id
        await this.stopNow()
        this.goOn(mine)
        if (known.kind !== "googlecast") {
            await this.dlnaPlays(mine, API_ENDPOINTS.DLNA_CAST.DlnaCastStart, { deviceId: id, url, title, positionMs, artworkUrl })
            return
        }
        if (this.dlnaActive) {
            this.dlnaActive = null
            await dlna(API_ENDPOINTS.DLNA_CAST.DlnaCastStop, { resume: false }).catch(() => undefined)
            this.goOn(mine)
        }
        this.emit({ state: "connecting", device: known.name, kind: "googlecast" })
        // the route as it is now; selecting a vanished one does nothing
        const fresh = (await GoogleCast.getDiscoveryManager().getDevices().catch(() => [] as Device[]))
            .find(device => GOOGLE_PREFIX + device.deviceId === id)
        this.goOn(mine)
        if (!fresh) return this.fail("gone")
        let castUrl: string
        try {
            castUrl = (await this.forward(fresh, url))!
        }
        catch (error) {
            this.goOn(mine)
            return this.fail(forwardCode(error))
        }
        this.goOn(mine)
        try {
            const session = await this.startSession(mine, fresh.deviceId)
            this.goOn(mine)
            this.endScan()
            await Promise.race([this.loadInto(session, castUrl, title, artworkUrl, positionMs), mine.aborted])
            this.goOn(mine)
            this.google = { device: fresh, name: known.name, title, artworkUrl }
            this.lastPositionMs = positionMs
            this.watchStatus(session)
            this.emit({ state: "started", device: known.name, kind: "googlecast" })
        }
        catch (error) {
            this.goOn(mine)
            this.endScan()
            await GoogleCast.getSessionManager().endCurrentSession(true).catch(() => undefined)
            await dlna(API_ENDPOINTS.DLNA_CAST.DlnaCastForwardClose).catch(() => undefined)
            this.goOn(mine)
            this.fail(error instanceof TimeoutError ? "no-answer" : "rejected")
        }
    }

    /** Hands a video to a DLNA TV; one it did not take leaves no session (the core tells its own refusal as an event) */
    private async dlnaPlays(mine: Connecting, endpoint: { endpoint: string, methods: readonly string[] }, data: unknown) {
        try {
            if (await dlna<boolean>(endpoint, data) !== false) return
            this.goOn(mine)
            this.dlnaActive = null
        }
        catch (error) {
            if (error instanceof Cancelled) throw error
            this.goOn(mine)
            this.dlnaActive = null
            this.fail("rejected")
        }
    }

    private devices(): CastDevice[] {
        return mergeDevices(this.dlnaDevices, this.googleDevices)
    }

    private forward(device: Device, url: string) {
        return dlna<string>(API_ENDPOINTS.DLNA_CAST.DlnaCastForward, { host: device.ipAddress.replace(/^\//, ""), url })
    }

    /** A TV that answers the selection only after the cancel: its session ends as soon as it starts */
    private endLateSession() {
        const sessions = GoogleCast.getSessionManager()
        this.late?.remove()
        const sub = sessions.onSessionStarted(() => {
            this.late?.remove()
            void sessions.endCurrentSession(true).catch(() => undefined)
        })
        const timer = setTimeout(() => this.late?.remove(), CONNECT_TIMEOUT_MS)
        this.late = {
            remove: () => {
                this.late = null
                clearTimeout(timer)
                sub.remove()
            },
        }
    }

    /** The first answer wins: started, failed, the timeout or a cancel. */
    private startSession(mine: Connecting, deviceId: string): Promise<CastSession> {
        const sessions = GoogleCast.getSessionManager()
        this.late?.remove()
        return new Promise<CastSession>((resolve, reject) => {
            const subs: { remove(): void }[] = []
            let settled = false
            const done = (run: () => void) => {
                if (settled) return
                settled = true
                clearTimeout(timer)
                subs.forEach(sub => sub.remove())
                run()
            }
            const timer = setTimeout(() => done(() => {
                this.endLateSession()
                reject(new TimeoutError())
            }), CONNECT_TIMEOUT_MS)
            subs.push(sessions.onSessionStarted(session => done(() => resolve(session))))
            subs.push(sessions.onSessionStartFailed((_session, error) => done(() => reject(new Error(error ?? "cast session failed")))))
            mine.aborted.catch(error => done(() => {
                this.endLateSession()
                reject(error)
            }))
            sessions.startSession(deviceId).catch(error => done(() => reject(error)))
        })
    }

    private async loadInto(session: CastSession, url: string, title: string, artworkUrl: string, positionMs: number) {
        await withTimeout(CONNECT_TIMEOUT_MS, session.client.loadMedia({
            autoplay: true,
            startTime: Math.max(0, positionMs) / 1000,
            mediaInfo: {
                contentUrl: url,
                // Matroska: the receiver plays it like Chrome does (H.264/HEVC/VP9/AV1 with AAC/Opus/…)
                contentType: "video/x-matroska",
                streamType: MediaStreamType.BUFFERED,
                metadata: { type: "movie", title, images: artworkUrl ? [{ url: artworkUrl }] : [] },
            },
        }))
    }

    private watchStatus(session: CastSession) {
        this.statusSub?.remove()
        this.statusSub = session.client.onMediaStatusUpdated(() => {
            void this.status()
        })
    }

    private async googleSession(): Promise<CastSession | null> {
        return GoogleCast.getSessionManager().getCurrentCastSession().catch(() => null)
    }

    /** play, pause, seek (to value ms), skip (by value ms), volume (to value percent); answers with a status. */
    async control(action: "play" | "pause" | "seek" | "skip" | "volume", value: number = 0) {
        if (!this.google) {
            if (this.dlnaActive) await dlna(API_ENDPOINTS.DLNA_CAST.DlnaCastControl, { action, value }).catch(() => this.fail("control-failed"))
            return
        }
        try {
            const session = await this.googleSession()
            if (!session) throw new Error("no cast session")
            const client = session.client
            if (action === "play") await client.play()
            else if (action === "pause") await client.pause()
            else if (action === "seek") await client.seek({ position: Math.max(0, value) / 1000 })
            else if (action === "skip") await client.seek({ position: Math.max(0, ((await client.getStreamPosition()) ?? 0) + value / 1000) })
            else session.setVolume(Math.min(100, Math.max(0, value)) / 100)
        }
        catch {
            return this.fail("control-failed")
        }
        await sleep(400)
        await this.status()
    }

    /** Plays url on the TV instead, from where it is now: another audio or subtitle track picked on the phone. */
    async switchStream(url: string) {
        const current = this.google
        if (!current) {
            if (this.dlnaActive) await dlna(API_ENDPOINTS.DLNA_CAST.DlnaCastSwitchStream, { url }).catch(() => this.fail("track-failed"))
            return
        }
        try {
            const session = await this.googleSession()
            if (!session) throw new Error("no cast session")
            const positionMs = ((await session.client.getStreamPosition()) ?? 0) * 1000
            const castUrl = (await this.forward(current.device, url))!
            await this.loadInto(session, castUrl, current.title, current.artworkUrl, positionMs)
        }
        catch {
            return this.fail("track-failed")
        }
        await this.status()
    }

    /** Plays another video (the next episode) on the TV in use from positionMs, without a new search. */
    async load(url: string, title: string, positionMs: number, artworkUrl: string) {
        const current = this.google
        if (!current) {
            if (!this.dlnaActive) return this.fail("not-connected")
            await this.connect(false, mine => this.dlnaPlays(mine, API_ENDPOINTS.DLNA_CAST.DlnaCastLoad, { url, title, positionMs, artworkUrl }))
            return
        }
        await this.connect(true, mine => this.loadOn(mine, current, url, title, positionMs, artworkUrl))
    }

    private async loadOn(mine: Connecting, current: GoogleSession, url: string, title: string, positionMs: number, artworkUrl: string) {
        this.emit({ state: "connecting", device: current.name, kind: "googlecast" })
        try {
            const session = await this.googleSession()
            if (!session) throw new Error("no cast session")
            const castUrl = (await this.forward(current.device, url))!
            this.goOn(mine)
            await Promise.race([this.loadInto(session, castUrl, title, artworkUrl, positionMs), mine.aborted])
        }
        catch (error) {
            this.goOn(mine)
            return this.fail(error instanceof TimeoutError ? "no-answer" : "rejected")
        }
        this.goOn(mine)
        // ended while loading
        if (this.google !== current) return
        this.google = { ...current, title, artworkUrl }
        this.lastPositionMs = positionMs
        // loaded: from here the status counts again, and a next episode no longer cancels this one
        if (this.connecting === mine) this.connecting = null
        this.emit({ state: "started", device: current.name, kind: "googlecast" })
        await this.status()
    }

    async status() {
        const current = this.google
        if (!current) {
            if (this.dlnaActive) await dlna(API_ENDPOINTS.DLNA_CAST.DlnaCastStatus).catch(() => undefined)
            else if (!this.connecting) this.emit({ state: "idle" })
            return
        }
        const session = await this.googleSession()
        if (!session) {
            // ended outside the app (the system's cast notification, the TV, another phone): the poll notices it, the
            // phone stays paused where the TV was (else the pill would stay up)
            if (this.google === current) await this.endedOutside()
            return
        }
        const [mediaStatus, volume] = await Promise.all([session.client.getMediaStatus().catch(() => null), session.getVolume().catch(() => 0)])
        const status = googleStatus(mediaStatus, volume)
        // a poll while the next episode loads: "status" would end "connecting" in the app, and a second tap on next would
        // then cancel the load and with it the TV's session
        if (!status || this.google !== current || this.connecting) return
        this.lastPositionMs = status.positionMs
        this.emit({ state: "status", device: current.name, kind: "googlecast", ...status })
    }

    private async endedOutside() {
        this.google = null
        this.statusSub?.remove()
        this.statusSub = null
        await dlna(API_ENDPOINTS.DLNA_CAST.DlnaCastForwardClose).catch(() => undefined)
        this.emit({ state: "stopped", positionMs: this.lastPositionMs, resume: false })
    }

    /** Ends casting; with resume the phone continues where the TV was. */
    async stop(resume: boolean) {
        if (this.connecting) return this.cancel()
        const current = this.google
        if (!current) {
            if (this.dlnaActive) await dlna(API_ENDPOINTS.DLNA_CAST.DlnaCastStop, { resume }).catch(() => undefined)
            return
        }
        const session = await this.googleSession()
        const positionMs = Math.round((((await session?.client.getStreamPosition().catch(() => 0)) ?? 0)) * 1000)
        await this.stopNow()
        this.emit({ state: "stopped", positionMs, resume })
    }

    /** The casting device, or null when nothing casts (the panel asks after the app restarted). */
    async current(): Promise<{ device: string, kind: CastKind } | null> {
        if (this.google) return { device: this.google.name, kind: "googlecast" }
        const current = await buildSeaQuery<CurrentCast | null>({
            endpoint: API_ENDPOINTS.DLNA_CAST.DlnaCastCurrent.endpoint, method: "GET", password: password(),
        }).catch(() => null)
        this.dlnaActive = current ? { device: current.device, kind: current.kind as CastKind } : null
        return this.dlnaActive
    }

    /** A new start stops the old session first, without a "stopped" event. */
    private async stopNow() {
        if (this.google) {
            this.google = null
            this.statusSub?.remove()
            this.statusSub = null
            const session = await this.googleSession()
            await session?.client.stop().catch(() => undefined)
            await GoogleCast.getSessionManager().endCurrentSession(true).catch(() => undefined)
            await dlna(API_ENDPOINTS.DLNA_CAST.DlnaCastForwardClose).catch(() => undefined)
        }
    }
}

/** Ends the way to a TV without an error for the panel */
class Cancelled extends Error {
    constructor() {
        super("cancelled")
    }
}

class TimeoutError extends Error {
    constructor() {
        super("timeout")
    }
}

function withTimeout<T>(ms: number, promise: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new TimeoutError()), ms)
        promise.then(value => {
            clearTimeout(timer)
            resolve(value)
        }, error => {
            clearTimeout(timer)
            reject(error)
        })
    })
}

export const castController = new CastController()

