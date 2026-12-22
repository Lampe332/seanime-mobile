// geschrieben nach: öffentliche Doku des Stremio-Addon-SDK (https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/responses/manifest.md), dem Plan Seanime_Stremio_Streams_Plan.md §4 (Geheimnis-Umgang, Grenzen) und debrid/debrid.ts (Schlüssel im gesicherten Speicher); kein Addon-Quelltext

import { CoreError } from "../errors"
import type { CoreEnvironment } from "../registry"
import { isRecord } from "./client"
import { type StreamResource, fetchManifest, hostOf, normalizeAddonUrl, streamResourceOf } from "./manifest"

/*
 * The user's stream addons. Their addresses often carry the user's keys, so the whole list lives in one entry of the
 * secured storage and nowhere else: not in core.db, not in the account's sync, not in a file backup. Outside the core
 * an addon is known by `stremio-addon:<n>` (a running number, never taken from the address), its name and its host.
 */

export const STREMIO_ADDONS_SECRET = "seanime-core-stremio-addons"
export const STREMIO_PROVIDER_PREFIX = "stremio-addon:"
export const ADDONS_MAX = 10
export const TOO_MANY_ADDONS = "You can add up to 10 addons"
export const ADDON_ALREADY_ADDED = "This addon is already added"
export const ADDONS_UNREADABLE = "The addon list cannot be read"
export const ADDON_NOT_FOUND = "This addon is off or removed"

export type StoredAddon = { number: number, url: string, name: string, version: string, enabled: boolean, resource: StreamResource }
type Stored = { next: number, addons: StoredAddon[] }

/** An addon as it leaves the core: without its address */
export type ListedAddon = { id: string, name: string, version: string, host: string, enabled: boolean }

export type AddonsEnvironment = Pick<CoreEnvironment, "fetch" | "secret" | "keepSecret">

const texts = (value: unknown) => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [])

function storedAddonOf(value: unknown): StoredAddon | null {
    if (!isRecord(value) || !isRecord(value.resource)) return null
    const { number, url, name } = value
    if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || typeof url !== "string" || url === "" || typeof name !== "string") return null
    return {
        number,
        url,
        name,
        version: typeof value.version === "string" ? value.version : "",
        enabled: value.enabled !== false,
        resource: { types: texts(value.resource.types), idPrefixes: Array.isArray(value.resource.idPrefixes) ? texts(value.resource.idPrefixes) : null },
    }
}

/** An unreadable list is an error, not an empty one: the next change would write over it */
async function readStored(environment: Pick<AddonsEnvironment, "secret">): Promise<Stored> {
    const raw = await environment.secret(STREMIO_ADDONS_SECRET)
    if (!raw) return { next: 1, addons: [] }
    let parsed: unknown
    try {
        parsed = JSON.parse(raw)
    }
    catch {
        throw new CoreError(ADDONS_UNREADABLE)
    }
    if (!isRecord(parsed) || !Array.isArray(parsed.addons)) throw new CoreError(ADDONS_UNREADABLE)
    const addons = parsed.addons.map(storedAddonOf).filter((addon): addon is StoredAddon => addon !== null).slice(0, ADDONS_MAX)
    const highest = addons.reduce((most, addon) => Math.max(most, addon.number), 0)
    const next = typeof parsed.next === "number" && Number.isInteger(parsed.next) ? parsed.next : 1
    return { next: Math.max(next, highest + 1), addons }
}

async function writeStored(environment: AddonsEnvironment, stored: Stored): Promise<void> {
    if (!environment.keepSecret) throw new CoreError("the secured storage is not available here")
    // kept also when empty: `next` must not start over, or a new addon would get an old one's kept answers
    await environment.keepSecret(STREMIO_ADDONS_SECRET, JSON.stringify(stored))
}

// one change after the other: two quick taps must not lose an addon
let changes: Promise<unknown> = Promise.resolve()

function change<T>(environment: AddonsEnvironment, work: (stored: Stored) => Promise<T> | T): Promise<T> {
    const run = changes.then(async () => {
        const stored = await readStored(environment)
        const result = await work(stored)
        await writeStored(environment, stored)
        return result
    })
    changes = run.catch(() => undefined)
    return run
}

function listed(addon: StoredAddon): ListedAddon {
    return { id: `${STREMIO_PROVIDER_PREFIX}${addon.number}`, name: addon.name, version: addon.version, host: hostOf(addon.url), enabled: addon.enabled }
}

function indexOf(stored: Stored, id: unknown): number {
    const index = typeof id === "string" ? stored.addons.findIndex(addon => `${STREMIO_PROVIDER_PREFIX}${addon.number}` === id) : -1
    if (index < 0) throw new CoreError(ADDON_NOT_FOUND, 404)
    return index
}

const bodyOf = (body: unknown) => (isRecord(body) ? body : {})

/** GET /api/v1/stremio/addons */
export async function readAddons(environment: Pick<AddonsEnvironment, "secret">): Promise<ListedAddon[]> {
    return (await readStored(environment)).addons.map(listed)
}

/** The stored addon of a provider id, address included (only for the core's own fetch); null: unknown */
export async function storedAddon(environment: Pick<AddonsEnvironment, "secret">, id: string): Promise<StoredAddon | null> {
    return (await readStored(environment)).addons.find(addon => `${STREMIO_PROVIDER_PREFIX}${addon.number}` === id) ?? null
}

/** The switched-on addons in the form of GET /api/v1/extensions/list/onlinestream-provider */
export async function stremioProviders(environment: Pick<AddonsEnvironment, "secret">) {
    // the other providers of the list do not depend on the addons
    const addons = await readAddons(environment).catch(error => {
        console.warn("stream addons:", error instanceof Error ? error.message : String(error))
        return []
    })
    return addons.filter(addon => addon.enabled)
        .map(addon => ({ id: addon.id, name: addon.name, lang: "multi", episodeServers: [] as string[], supportsDub: false }))
}

/** POST /api/v1/stremio/addons `{ url }`: reads the manifest, takes the addon only when it gives streams */
export async function addAddon(environment: AddonsEnvironment, body: unknown): Promise<ListedAddon[]> {
    const text = bodyOf(body).url
    const url = normalizeAddonUrl(typeof text === "string" ? text : "")
    const before = await readStored(environment)
    if (before.addons.length >= ADDONS_MAX) throw new CoreError(TOO_MANY_ADDONS, 400)
    if (before.addons.some(addon => addon.url === url)) throw new CoreError(ADDON_ALREADY_ADDED, 400)
    const manifest = await fetchManifest(environment.fetch, url)
    const resource = streamResourceOf(manifest)!
    return change(environment, stored => {
        if (stored.addons.length >= ADDONS_MAX) throw new CoreError(TOO_MANY_ADDONS, 400)
        if (stored.addons.some(addon => addon.url === url)) throw new CoreError(ADDON_ALREADY_ADDED, 400)
        stored.addons.push({ number: stored.next, url, name: manifest.name, version: manifest.version, enabled: true, resource })
        stored.next += 1
        return stored.addons.map(listed)
    })
}

/** DELETE /api/v1/stremio/addons `{ id }` */
export async function removeAddon(environment: AddonsEnvironment, body: unknown): Promise<ListedAddon[]> {
    return change(environment, stored => {
        stored.addons.splice(indexOf(stored, bodyOf(body).id), 1)
        return stored.addons.map(listed)
    })
}

export async function setAddonEnabled(environment: AddonsEnvironment, id: string, enabled: boolean): Promise<ListedAddon[]> {
    return updateAddon(environment, { id, enabled })
}

export async function moveAddon(environment: AddonsEnvironment, id: string, index: number): Promise<ListedAddon[]> {
    return updateAddon(environment, { id, index })
}

/** PATCH /api/v1/stremio/addons `{ id, enabled?, index? }`: switches an addon and/or moves it to `index` */
export async function updateAddon(environment: AddonsEnvironment, body: unknown): Promise<ListedAddon[]> {
    const request = bodyOf(body)
    const { enabled, index } = request
    if (enabled !== undefined && typeof enabled !== "boolean") throw new CoreError("enabled must be true or false", 400)
    if (index !== undefined && (typeof index !== "number" || !Number.isInteger(index) || index < 0)) throw new CoreError("index must be a whole number", 400)
    return change(environment, stored => {
        const at = indexOf(stored, request.id)
        const addon = stored.addons[at]!
        if (typeof enabled === "boolean") addon.enabled = enabled
        if (typeof index === "number") {
            stored.addons.splice(at, 1)
            stored.addons.splice(Math.min(index, stored.addons.length), 0, addon)
        }
        return stored.addons.map(listed)
    })
}
