// The gate to the Aniyomi extension host (Aniyomi plan 10.1/10.3). App code imports only "@/aniyomi"; a build without
// the host gets absent.ts in place of this file (metro.config.js), with the same names. Exported names stay neutral
// (Hermes bytecode keeps property names).
import { requireOptionalNativeModule } from "expo"

import type { StreamEnvironment } from "@/core/streams/onlinestream"

import { type HostClient, createHostClient } from "./client"
import { type HostBridge, hostBridge } from "./core/bridge"
import { type Provider, type ProviderListing, aniyomiProvider, listingOf } from "./core/provider"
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
 * The host's loaded sources as online stream providers: the entry for the provider list, and `connect` for the provider
 * itself (onlinestream.ts providerOf). Without the host, or when it cannot be asked, an empty list: the JS providers
 * stay usable.
 */
export async function hostOnlinestreamProviders(): Promise<(ProviderListing & { connect(environment: StreamEnvironment): Promise<Provider> })[]> {
    if (!bridge) return []
    const sources = await bridge.sources().catch((error: unknown) => {
        console.warn("stream sources of the host:", error instanceof Error ? error.message : String(error))
        return []
    })
    return sources.map(source => {
        const listing = listingOf(source)
        return { ...listing, connect: (environment: StreamEnvironment) => aniyomiProvider(environment, listing.id, bridge) }
    })
}
