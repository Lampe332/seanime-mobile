// geschrieben nach: docs/NATIVE-UMBAU.md (Ablage je Folge, Fortsetzen) und docs/EIGENER-KERN.md §4o (alte Downloads des Servers, Phase 4c); kein Server-Quelltext

import { eq } from "drizzle-orm"
import { inOrder } from "../database/database"
import { offlineItems, offlineMoves, offlineSettings } from "../database/schema"
import { oldEpisodes } from "./legacy"
import type { OfflineEnvironment, OfflineItem, Row, Service } from "./types"
import { change, finish, networkChanged, onLoaderEvent, pump, rowOf, store, tell, unasked, UNKNOWN_NETWORK, wakeBroken } from "./queue"

let service: Promise<Service> | null = null
let filesRoot: string | null = null
/** The episodes taken over from the server: their files and pictures stay in the server's folder */
let oldRoot: string | null = null
const oldIds = new Set<string>()
export const oldAssets = new Set<string>()
/** `core?move=again` came before the service began: its start takes them over again */
let oldAgain = false

/** The address of a saved picture (coverAsset, bannerAsset, episodeImageAsset) on the device; null like offlineFileAddress */
export function offlineArtworkAddress(asset: string): string | null {
    if (!filesRoot) return null
    return `${oldAssets.has(asset) && oldRoot ? oldRoot : filesRoot}/artwork/${encodeURIComponent(asset)}`
}

/**
 * The address of a saved file for the player, straight from the device's storage; null while the area is off or the
 * core has not looked at its downloads yet (the server delivers the file then).
 */
export function offlineFileAddress(id: string, file: string): string | null {
    if (!filesRoot) return null
    return `${oldIds.has(id) && oldRoot ? oldRoot : filesRoot}/episodes/${encodeURIComponent(id)}/${encodeURIComponent(file)}`
}

/** Ends the core's work on the downloads and forgets what it kept in memory (the tests; the files and rows stay) */
export async function forgetOfflineService(): Promise<void> {
    const running = service
    service = null
    filesRoot = null
    oldRoot = null
    oldIds.clear()
    oldAssets.clear()
    handedOn.clear()
    const s = await running?.catch(() => null)
    if (!s) return
    s.ends.forEach(end => end())
    if (s.retryTimer) clearTimeout(s.retryTimer)
    if (s.progressTimer) clearTimeout(s.progressTimer)
    if (s.wakeAt !== 0) s.environment.device.wakeIn?.(null)
}

async function start(environment: OfflineEnvironment): Promise<Service> {
    const database = await environment.core.database()
    const s: Service = {
        environment,
        rows: new Map((await database.select().from(offlineItems)).map((stored): [string, Row] => [stored.id, rowOf(stored)])),
        wifiOnly: (await database.select().from(offlineSettings))[0]?.wifiOnly ?? false,
        network: await environment.device.network().catch(() => UNKNOWN_NETWORK),
        active: new Set(), resting: new Map(),
        broken: new Set(),
        holdUntil: 0,
        holds: 0,
        full: false,
        turns: new Map(),
        leaving: new Map(),
        ends: [],
        retryTimer: null,
        progressTimer: null,
        wakeAt: 0,
    }
    filesRoot = environment.device.root
    oldRoot = environment.device.oldRoot ?? null
    const again = oldAgain
    oldAgain = false
    const moved = await takeOldEpisodes(s, again).catch(() => null)
    if (moved) environment.device.told?.(`move from the server${again ? " (again)" : ""}: saved episodes taken ${moved.taken}, left with the server ${moved.left}`)
    rememberOld(s)
    s.ends.push(environment.device.loader.listen(event => unasked(s, "event of the loader", () => onLoaderEvent(s, event))))
    // the wait before a new try is over, told by the device because the timer may have stood still
    if (environment.device.onWake) s.ends.push(environment.device.onWake(() => unasked(s, "wake", async () => pump(s))))
    s.ends.push(environment.device.onNetwork(network => unasked(s, "network", async () => {
        // the device also reports what stays the same: only another network ends a wait for the connection
        if (network.known !== s.network.known || network.connected !== s.network.connected || network.metered !== s.network.metered) wakeBroken(s)
        s.network = network
        await networkChanged(s)
    })))
    // what was on its way when the app ended: finished meanwhile, still held by the system, or to be continued
    // (a full storage refuses the notes of it: the downloads begin all the same)
    for (const row of s.rows.values()) {
        if (row.item.status !== "resolving" && row.item.status !== "downloading") continue
        const status = row.item.status === "downloading" ? await environment.device.loader.status(row.item.id).catch(() => null) : null
        // an event of the loader was quicker
        if (row.item.status !== "resolving" && row.item.status !== "downloading") continue
        if (status?.state === "done") {
            await finish(s, row, status.bytes).catch(() => undefined)
        }
        else if (status?.state === "running" || status?.state === "queued") {
            s.active.add(row.item.id)
        }
        else {
            await change(s, row, { status: "queued" }).catch(() => undefined)
        }
    }
    // the network may be another one than when the app ended: what the system still holds may not load on it any more
    await networkChanged(s)
    return s
}

const sameEpisode = (a: OfflineItem, b: OfflineItem) => a.mediaId === b.mediaId && a.episode === b.episode && a.dubbed === b.dubbed

/** The saved pictures an episode names (coverAsset, bannerAsset, episodeImageAsset) */
export const assetsOf = (item: OfflineItem): string[] => [item.coverAsset, item.bannerAsset, item.episodeImageAsset].filter((asset): asset is string => !!asset)

export function rememberOld(s: Service): void {
    oldIds.clear()
    oldAssets.clear()
    for (const row of s.rows.values()) {
        if (!row.source.old) continue
        oldIds.add(row.item.id)
        for (const asset of assetsOf(row.item)) oldAssets.add(asset)
    }
}

/**
 * Takes the server's finished episodes over, read only: once per core.db (`offline_moves`), or again on purpose. An
 * episode the core has already (same id, or the same episode in the same audio) stays as it is, so another run adds
 * only what is new. null: it ran before; else how many were taken and how many stay with the server. A list that is
 * not readable leaves no note: the next start tries again.
 */
async function takeOldEpisodes(s: Service, again: boolean): Promise<{ taken: number, left: number } | null> {
    const database = await s.environment.core.database()
    if (!again && (await inOrder(database, () => database.select().from(offlineMoves).where(eq(offlineMoves.part, "episodes")))).length > 0) return null
    const text = await s.environment.device.oldQueue?.() ?? null
    const found = text === null ? { items: [], left: 0 } : oldEpisodes(text)
    const known = found.items.filter(item => !s.rows.has(item.id) && ![...s.rows.values()].some(row => sameEpisode(row.item, item)))
    // the server's list still names an episode deleted in the core since: without its video it is not taken again
    const { has, oldRoot: serverRoot } = s.environment.device
    const fresh: OfflineItem[] = []
    for (const item of known) {
        if (has && serverRoot && !(await has(`${serverRoot}/episodes/${item.id}/${item.files.video}`).catch(() => true))) continue
        fresh.push(item)
    }
    let order = [...s.rows.values()].reduce((highest, row) => Math.max(highest, row.item.order), 0)
    for (const item of fresh) {
        const row: Row = { item: { ...item, order: ++order }, source: { old: true }, tries: 0, retryAt: 0 }
        s.rows.set(item.id, row)
        await store(s, row)
    }
    const note = { count: fresh.length, movedAt: s.environment.core.now() }
    await inOrder(database, () => database.insert(offlineMoves).values({ part: "episodes", ...note }).onConflictDoUpdate({ target: offlineMoves.part, set: note }))
    return { taken: fresh.length, left: found.left + found.items.length - fresh.length }
}

/** Link `core?move=again`: takes the server's finished episodes over again; only new ones are added */
export async function repeatOldEpisodes(): Promise<{ taken: number, left: number } | null> {
    // not begun yet: the start does it (null)
    if (!service) {
        oldAgain = true
        return null
    }
    const s = await service
    const result = await takeOldEpisodes(s, true)
    rememberOld(s)
    tell(s)
    return result
}

/** The one service of the app: begun with the first request, it goes on with what the last start left */
export async function serviceOf(environment: OfflineEnvironment): Promise<Service> {
    service ??= start(environment).catch(error => {
        service = null
        throw error
    })
    const s = await service
    // the newest request's environment: its waits are the ones the host watches now
    s.environment = environment
    return s
}

/** The episodes the 80 % handed on while they still play, until the player stops */
export const handedOn = new Set<string>()
