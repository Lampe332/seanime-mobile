// geschrieben nach: Seanime_Tracking_Dienste_Plan.md §4 (scrobble.ts), Lauf L2

import { eq } from "drizzle-orm"
import { anilistMedia } from "../database/schema"
import type { CoreEnvironment } from "../registry"
import { incognitoOn } from "../settings/incognito"
import { trackerAvailable } from "./config"
import { simklItemOf, type TrackerItem, trackerItemKey, type TrackerMedia } from "./ids"
import { liveSession, sendTrackerQueue } from "./queue"
import { simklScrobble, type SimklHistoryPayload, type SimklScrobbleAction } from "./simkl"
import { accountOf, enqueueTracker } from "./store"
import "./trakt"
import type { TrackerSession } from "./types"

/*
 * What the player tells (playback.ts hearPlayer) goes to SIMKL as it happens: start, pause, stop. These are never kept
 * for later; only a watched episode whose stop did not get through goes into the queue as history with its time. Only
 * with "Send watched episodes automatically" on and never in incognito mode. Offline episodes tell the core nothing.
 * SIMKL takes one scrobble per user every 20 s and wants no heartbeats: a start or pause inside that time waits for
 * its end (only the latest one goes), a stop inside it goes into the queue as history instead.
 */

export type ScrobbleEvent = "loaded" | "status" | "paused" | "completed" | "closed"

export type HeardPlayback = { id: string, mediaId: number, episodeNumber: number, currentTime: number, duration: number }

type State = "playing" | "paused" | "stopped"

const states = new Map<string, State>()
const chains = new Map<string, Promise<void>>()

/** SIMKL's lock per user between two scrobbles */
export const SCROBBLE_GAP_MS = 20_000
let lastScrobbleAt: number | null = null
let held: { timer: ReturnType<typeof setTimeout>, run: () => Promise<void> } | null = null

function dropHeld() {
    if (held) clearTimeout(held.timer)
    held = null
}

export function forgetScrobbles() {
    states.clear()
    chains.clear()
    dropHeld()
    lastScrobbleAt = null
}

/** inside the lock: how long until it is over, else 0 */
function lockLeft(environment: CoreEnvironment): number {
    return lastScrobbleAt === null ? 0 : Math.max(0, lastScrobbleAt + SCROBBLE_GAP_MS - environment.now())
}

function live(action: SimklScrobbleAction, item: TrackerItem, progress: number, session: TrackerSession, environment: CoreEnvironment): Promise<number> {
    dropHeld()
    lastScrobbleAt = environment.now()
    return simklScrobble(action, item, progress, session, environment)
}

/** a start or pause inside the lock: sent once it is over, replaced by a later one */
function hold(action: SimklScrobbleAction, item: TrackerItem, progress: number, session: TrackerSession, wait: number, environment: CoreEnvironment) {
    dropHeld()
    const run = () => live(action, item, progress, session, environment).then(() => undefined)
    held = { run, timer: setTimeout(() => void run(), wait) }
}

/** test hook: sends what waits for the lock's end now */
export async function sendHeldScrobble(): Promise<void> {
    const waiting = held
    if (waiting) await waiting.run()
}

async function queueWatched(key: string, item: TrackerItem, environment: CoreEnvironment) {
    const payload: SimklHistoryPayload = { item, watchedAt: environment.now() }
    await enqueueTracker("simkl", { kind: "history", item: key, payload, watchedAt: payload.watchedAt }, environment)
}

/** 80 or more marks the episode as watched on SIMKL */
export const WATCHED_PERCENT = 80

async function trackerMediaOf(mediaId: number, environment: CoreEnvironment): Promise<TrackerMedia> {
    const database = await environment.database()
    const [row] = await database.select({ content: anilistMedia.content }).from(anilistMedia).where(eq(anilistMedia.anilistId, mediaId)).limit(1)
    const content = row?.content ?? {}
    const malId = typeof content.idMal === "number" ? content.idMal : null
    return { anilistId: mediaId, malId, movie: content.format === "MOVIE" }
}

async function itemOf(mediaId: number, episodeNumber: number, environment: CoreEnvironment): Promise<{ item: TrackerItem, key: string } | null> {
    const media = await trackerMediaOf(mediaId, environment)
    const episode = media.movie ? null : { number: episodeNumber }
    const item = simklItemOf(media, episode)
    return item && { item, key: trackerItemKey(media, episode) }
}

/** the sign-in when this kind of sending is allowed, else null */
async function allowedSession(manual: boolean, environment: CoreEnvironment): Promise<TrackerSession | null> {
    if (!trackerAvailable("simkl")) return null
    const account = await accountOf("simkl", environment)
    if (!account || !(manual ? account.sendManual : account.sendAuto)) return null
    if (!manual && await incognitoOn(environment)) return null
    return liveSession("simkl", environment)
}

function percentOf(playback: HeardPlayback): number {
    return playback.duration > 0 ? (playback.currentTime / playback.duration) * 100 : 0
}

async function heard(event: ScrobbleEvent, playback: HeardPlayback, environment: CoreEnvironment): Promise<void> {
    const state = states.get(playback.id)
    let action: SimklScrobbleAction
    if (event === "loaded" || event === "status") action = "start"
    else if (event === "completed") action = "stop"
    else action = "pause"
    if (event === "closed") states.delete(playback.id)
    if (state === "stopped" && event !== "loaded") return
    if (event === "closed" && state === undefined) return

    const session = await allowedSession(false, environment)
    if (!session) return
    const found = await itemOf(playback.mediaId, playback.episodeNumber, environment)
    if (!found) return
    const progress = action === "stop" ? Math.max(WATCHED_PERCENT, percentOf(playback)) : percentOf(playback)
    if (event !== "closed") states.set(playback.id, action === "start" ? "playing" : action === "pause" ? "paused" : "stopped")
    const wait = lockLeft(environment)
    if (action !== "stop") {
        if (wait > 0) hold(action, found.item, progress, session, wait, environment)
        else await live(action, found.item, progress, session, environment)
        return
    }
    if (wait > 0) {
        dropHeld()
        await queueWatched(found.key, found.item, environment)
    } else {
        const status = await live(action, found.item, progress, session, environment)
        if (!((status >= 200 && status < 300) || status === 409)) await queueWatched(found.key, found.item, environment)
    }
    void sendTrackerQueue("simkl", environment)
}

/**
 * Hears one player event in order per playback. A status every second is only worth something after a pause (the
 * playback went on), so it costs nothing otherwise.
 */
export function scrobbleHeard(event: ScrobbleEvent, playback: HeardPlayback, environment: CoreEnvironment): Promise<void> {
    if (event === "status" && states.get(playback.id) !== "paused") return Promise.resolve()
    if (event === "status") states.set(playback.id, "playing")
    const copy = { ...playback }
    const before = chains.get(playback.id) ?? Promise.resolve()
    const run = before
        .then(() => heard(event === "status" ? "loaded" : event, copy, environment))
        .catch((error: unknown) => console.log(`[Core] info tracker: scrobble failed: ${error instanceof Error ? error.message : String(error)}`))
    chains.set(playback.id, run)
    void run.then(() => {
        if (chains.get(playback.id) === run) chains.delete(playback.id)
    })
    return run
}

/** An episode marked by hand (not by the player): queued as history only with "Also send episodes I mark myself" on */
export async function scrobbleMarked(mediaId: number, episodeNumber: number, environment: CoreEnvironment): Promise<boolean> {
    const session = await allowedSession(true, environment)
    if (!session) return false
    const found = await itemOf(mediaId, episodeNumber, environment)
    if (!found) return false
    const payload: SimklHistoryPayload = { item: found.item, watchedAt: environment.now() }
    const queued = await enqueueTracker("simkl", { kind: "history", item: found.key, payload, watchedAt: payload.watchedAt }, environment)
    if (queued) void sendTrackerQueue("simkl", environment)
    return queued
}
