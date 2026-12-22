// geschrieben nach: öffentliche Doku des Stremio-Addon-SDK (https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/responses/manifest.md: id, name, version, resources als Text oder { name, types, idPrefixes }, types, idPrefixes, behaviorHints); kein Addon-Quelltext

import type { HttpFetch } from "../anilist/client"
import { CoreError } from "../errors"
import { askAddon, isRecord } from "./client"

/*
 * An addon is known by its base address (the manifest's address without "/manifest.json"). Plain http is taken only for
 * addresses in the home network (localhost, *.local, 127/8, 10/8, 172.16/12, 192.168/16, 169.254/16, ::1, fc00::/7,
 * fe80::/10); everything else has to be https.
 */

export const ADDON_URL_MAX_CHARS = 4096
export const MANIFEST_TIMEOUT_MS = 10_000
export const INVALID_ADDON_URL = "This is not a valid addon link"
export const PLAIN_HTTP_ADDON_URL = "Outside your home network an addon link needs https"
export const ADDON_NEEDS_SETUP = "This addon has to be set up on its own page first"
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

/** Loopback, link-local or private IPv6 (::1, fe80::/10, fc00::/7), host given with its brackets */
function isHomeIpv6(host: string): boolean {
    const address = host.slice(1, -1)
    if (!/^[0-9a-f:.]+$/.test(address) || !address.includes(":")) return false
    if (/^(0{0,4}:){2,7}0{0,3}1$/.test(address) || address === "::1") return true
    const first = /^([0-9a-f]{1,4}):/.exec(address)?.[1]
    if (!first) return false
    const value = parseInt(first, 16)
    return (value & 0xfe00) === 0xfc00 || (value & 0xffc0) === 0xfe80
}

/** localhost, *.local or a loopback, link-local or private address of the home network */
function isHomeNetwork(host: string): boolean {
    if (host === "localhost" || host.endsWith(".localhost")) return true
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.local$/.test(host)) return true
    if (host.startsWith("[") && host.endsWith("]")) return isHomeIpv6(host)
    const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)?.slice(1).map(Number)
    if (!parts || parts.some(part => part > 255)) return false
    const [a, b] = parts
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
}

/** The addon's base address from what the user pasted; throws a CoreError (400) when it cannot be one */
export function normalizeAddonUrl(input: string): string {
    let url = input.trim()
    if (url.length === 0 || url.length > ADDON_URL_MAX_CHARS || /\s/.test(url)) throw new CoreError(INVALID_ADDON_URL, 400)
    if (/^stremio:\/\//i.test(url)) url = "https://" + url.slice("stremio://".length)
    // an addon's settings page has the same address with /configure behind it
    url = url.replace(/\/manifest\.json$/i, "").replace(/\/+$/, "").replace(/([^/])\/configure$/i, "$1")
    const scheme = /^(https?):\/\//i.exec(url)?.[1]?.toLowerCase()
    const host = hostOf(url)
    if (!scheme || host === "" || /[^a-z0-9.\-[\]:]/.test(host)) throw new CoreError(INVALID_ADDON_URL, 400)
    if (scheme === "http" && !isHomeNetwork(host)) throw new CoreError(PLAIN_HTTP_ADDON_URL, 400)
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

/** Reads `<base>/manifest.json`; an addon that is not set up yet or has no `stream` resource is refused with 400 */
export async function fetchManifest(fetch: HttpFetch, base: string, timeoutMs: number = MANIFEST_TIMEOUT_MS): Promise<StremioManifest> {
    const manifest = manifestOf(await askAddon(fetch, `${base}/manifest.json`, timeoutMs))
    if (manifest.configurationRequired) throw new CoreError(ADDON_NEEDS_SETUP, 400)
    if (!streamResourceOf(manifest)) throw new CoreError(NO_STREAM_RESOURCE, 400)
    return manifest
}
