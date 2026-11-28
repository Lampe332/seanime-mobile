// geschrieben nach: öffentliche Doku des Stremio-Addon-SDK (https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/responses/manifest.md: id, name, version, resources als Text oder { name, types, idPrefixes }, types, idPrefixes, behaviorHints); kein Addon-Quelltext

import type { HttpFetch } from "../anilist/client"
import { CoreError } from "../errors"
import { askAddon, isRecord } from "./client"

/*
 * An addon is known by its base address (the manifest's address without "/manifest.json"). Plain http is taken only for
 * addresses in the home network (10/8, 172.16/12, 192.168/16, localhost); everything else has to be https.
 */

export const ADDON_URL_MAX_CHARS = 4096
export const MANIFEST_TIMEOUT_MS = 10_000
export const INVALID_ADDON_URL = "This is not a valid addon link"
export const NO_STREAM_RESOURCE = "This addon gives no streams (only catalogs or metadata)"

export type StremioManifest = {
    id: string
    name: string
    version: string
    resources: unknown[]
    types: string[]
    idPrefixes: string[] | null
    configurationRequired: boolean
}

/** What the addon's `stream` resource takes: its types, and the id beginnings (null: any id) */
export type StreamResource = { types: string[], idPrefixes: string[] | null }

const text = (value: unknown) => (typeof value === "string" ? value : "")
const texts = (value: unknown) => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string" && entry !== "") : [])

/** The host of an address without user info and port, lower case ("" when there is none) */
export function hostOf(url: string): string {
    const authority = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i.exec(url)?.[1] ?? ""
    const host = authority.slice(authority.lastIndexOf("@") + 1)
    if (host.startsWith("[")) return host.slice(0, host.indexOf("]") + 1).toLowerCase()
    return host.replace(/:\d*$/, "").toLowerCase()
}

/** localhost or a private IPv4 address of the home network */
function isHomeNetwork(host: string): boolean {
    if (host === "localhost") return true
    const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)?.slice(1).map(Number)
    if (!parts || parts.some(part => part > 255)) return false
    const [a, b] = parts
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

/** The addon's base address from what the user pasted; throws a CoreError (400) when it cannot be one */
export function normalizeAddonUrl(input: string): string {
    let url = input.trim()
    if (url.length === 0 || url.length > ADDON_URL_MAX_CHARS || /\s/.test(url)) throw new CoreError(INVALID_ADDON_URL, 400)
    if (/^stremio:\/\//i.test(url)) url = "https://" + url.slice("stremio://".length)
    url = url.replace(/\/manifest\.json$/i, "").replace(/\/+$/, "")
    const scheme = /^(https?):\/\//i.exec(url)?.[1]?.toLowerCase()
    const host = hostOf(url)
    if (!scheme || host === "" || /[^a-z0-9.\-[\]:]/.test(host)) throw new CoreError(INVALID_ADDON_URL, 400)
    if (scheme === "http" && !isHomeNetwork(host)) throw new CoreError(INVALID_ADDON_URL, 400)
    return url
}

/** The manifest's `stream` resource, or null when the addon gives no streams */
export function streamResourceOf(manifest: StremioManifest): StreamResource | null {
    for (const resource of manifest.resources) {
        if (resource === "stream") return { types: manifest.types, idPrefixes: manifest.idPrefixes }
        if (isRecord(resource) && resource.name === "stream") {
            const types = texts(resource.types)
            return {
                types: types.length > 0 ? types : manifest.types,
                idPrefixes: Array.isArray(resource.idPrefixes) ? texts(resource.idPrefixes) : manifest.idPrefixes,
            }
        }
    }
    return null
}

/** The manifest in the core's form; throws a CoreError when it is none */
export function manifestOf(raw: Record<string, unknown>): StremioManifest {
    const name = text(raw.name).trim()
    if (name === "" || !Array.isArray(raw.resources)) throw new CoreError("The addon's manifest is not valid", 502)
    const hints = isRecord(raw.behaviorHints) ? raw.behaviorHints : {}
    return {
        id: text(raw.id),
        name: name.slice(0, 80),
        version: text(raw.version),
        resources: raw.resources,
        types: texts(raw.types),
        idPrefixes: Array.isArray(raw.idPrefixes) ? texts(raw.idPrefixes) : null,
        configurationRequired: hints.configurationRequired === true,
    }
}

/** Reads `<base>/manifest.json`; an addon without a `stream` resource is refused with 400 */
export async function fetchManifest(fetch: HttpFetch, base: string, timeoutMs: number = MANIFEST_TIMEOUT_MS): Promise<StremioManifest> {
    const manifest = manifestOf(await askAddon(fetch, `${base}/manifest.json`, timeoutMs))
    if (!streamResourceOf(manifest)) throw new CoreError(NO_STREAM_RESOURCE, 400)
    return manifest
}
