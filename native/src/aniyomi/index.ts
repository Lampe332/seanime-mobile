// The gate to the Aniyomi extension host (Aniyomi plan 10.1/10.3). App code imports only "@/aniyomi"; a build without
// the host gets absent.ts in place of this file (metro.config.js), with the same names. Exported names stay neutral
// (Hermes bytecode keeps property names).
import { requireOptionalNativeModule } from "expo"

import { type HostClient, createHostClient } from "./client"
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
