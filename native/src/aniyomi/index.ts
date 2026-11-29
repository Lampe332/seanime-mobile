// The gate to the Aniyomi extension host (Aniyomi plan 10.1/10.3). App code imports only "@/aniyomi"; a build without
// the host gets absent.ts in place of this file (metro.config.js), with the same names. Exported names stay neutral
// (Hermes bytecode keeps property names).
import { requireOptionalNativeModule } from "expo"

import { type ComponentType, createElement } from "react"

import * as Crypto from "expo-crypto"

import type { CoreDatabase } from "@/core/database/database"
import type { CoreRoute } from "@/core/registry"
import type { StreamEnvironment } from "@/core/streams/onlinestream"
import type { SourceEntry } from "@/main/extensions/_lib/source-picker"

import { type HostClient, createHostClient } from "./client"
import { deviceApkCache } from "./core/install"
import { createHostRoutes, storedSources } from "./core/routes"
import { HOST_ENDPOINTS } from "./endpoints"
import { type HostBridge, type ListedSource, hostBridge } from "./core/bridge"
import { type HostMangaProvider, type MangaListing, hostManga } from "./core/manga-provider"
import { type Provider, type ProviderListing, aniyomiProvider, isAniyomiId, listingOf } from "./core/provider"
import { runAniyomiSelftest } from "./selftest"
import type { HostNativeModule } from "./types"

// null while the native module (modules/core-aniyomi) is not in the build
const nativeHost = requireOptionalNativeModule<HostNativeModule>("CoreAniyomi")

export function hostAvailable(): boolean {
    return nativeHost !== null
}

export const hostClient: HostClient | null = nativeHost ? createHostClient(nativeHost) : null

export function runHostSelftest(): Promise<void> {
    return runAniyomiSelftest(hostClient)
}

const bridge: HostBridge | null = hostClient ? hostBridge(hostClient) : null

/**
 * The installed sources from the store: no host call, so a list does not bind the host. Without a store (a caller that
 * uses the source right away, onlinestream.ts providerOf) the host's answer. A failure: an empty list
 */
async function listedSources(database: (() => Promise<CoreDatabase>) | undefined, what: string): Promise<ListedSource[]> {
    try {
        if (!database) return bridge ? await bridge.sources() : []
        return await storedSources(await database())
    } catch (error) {
        console.warn(`${what} sources of the host:`, error instanceof Error ? error.message : String(error))
        return []
    }
}

/**
 * The host's installed sources as online stream providers: the entry for the provider list, and `connect` for the
 * provider itself (onlinestream.ts providerOf). With `database` the list comes from the store and only `connect` and
 * its calls bind the host. Without the host an empty list: the JS providers stay usable.
 */
export async function hostOnlinestreamProviders(database?: () => Promise<CoreDatabase>): Promise<(ProviderListing & { connect(environment: StreamEnvironment): Promise<Provider> })[]> {
    if (!bridge) return []
    const sources = await listedSources(database, "stream")
    return sources.filter(source => source.kind !== "manga").map(source => {
        const listing = listingOf(source)
        return { ...listing, connect: (environment: StreamEnvironment) => aniyomiProvider(environment, listing.id, bridge, source.pkg) }
    })
}

const manga = hostClient ? hostManga(hostClient, count => Crypto.getRandomBytes(count)) : null

/** The host's installed manga sources as manga providers (manage.ts mangaProviders), from the store; without the host an empty list */
export async function hostMangaProviders(database: () => Promise<CoreDatabase>): Promise<MangaListing[]> {
    if (!bridge || !manga) return []
    return manga.providers(await listedSources(database, "manga"))
}

/** The manga provider of the host for an id of hostMangaProviders, null for any other id (manga.ts providerOf) */
export async function hostMangaProvider(id: string): Promise<HostMangaProvider | null> {
    return manga ? manga.provider(id) : null
}

/** Whether an online stream provider is one of the host's sources (the player holds the host only for those) */
export function isHostProvider(id: string): boolean {
    return isAniyomiId(id)
}

/** Keeps the host process bound while held (the manga reader while it is open); the number of holds */
export async function holdHost(): Promise<number> {
    return nativeHost ? nativeHost.holdHost() : 0
}

export async function releaseHost(): Promise<number> {
    return nativeHost ? nativeHost.releaseHost() : 0
}

export { HOST_ENDPOINTS }

const FETCH_MS = 30_000

async function fetchBytes(url: string): Promise<Uint8Array> {
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), FETCH_MS)
    try {
        const response = await fetch(url, { signal: abort.signal })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return new Uint8Array(await response.arrayBuffer())
    } finally {
        clearTimeout(timer)
    }
}

/** The core's routes of the host (switch, repos, extensions); registry.ts mounts them */
export function registerHostRoutes(): CoreRoute[] {
    return createHostRoutes({
        host: hostClient,
        fetchBytes,
        cache: deviceApkCache(),
        sha256Hex: text => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text),
    })
}

/** The host's installed sources for the sources sheet (hooks.ts), loaded on first use like the section */
export function useHostPickerSources(): SourceEntry[] {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const hooks = require("./hooks") as { useHostPickerSources: () => SourceEntry[] }
    return hooks.useHostPickerSources()
}

/** "Check for updates" for this host's repos (hooks.ts): one fresh read, answers the number of updates */
export function useCheckHostUpdates(): () => Promise<number> {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const hooks = require("./hooks") as { useCheckHostUpdates: () => () => Promise<number> }
    return hooks.useCheckHostUpdates()
}

/** The extensions screen's section for this host (ui/extensions-section.tsx), loaded only when the screen shows it */
export function HostExtensionsSection(props: { className?: string }) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { ExtensionsSection } = require("./ui/extensions-section") as { ExtensionsSection: ComponentType<{ className?: string }> }
    return createElement(ExtensionsSection, props)
}
