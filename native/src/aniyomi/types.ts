// Kinds of host failures (Aniyomi plan section 5, plus "host" from 10.1 b and "incompatible" from 10.4 3.5).
export type HostErrorKind =
    | "untrusted"
    | "lib-version"
    | "linkage"
    | "not-loaded"
    | "timeout"
    | "crashed"
    // the process ended because of another call (its time limit, or a crash with calls of several sources open)
    | "restarted"
    | "cloudflare"
    | "http"
    | "unsupported"
    | "source"
    | "host"
    | "incompatible"

// The native module CoreAniyomi (modules/core-aniyomi, typed in its index.ts), with the hold of the host process:
// holdHost/releaseHost answer the number of holds; the binding stays while one is held (Aniyomi plan 11.2 d)
import type { CoreAniyomiNative } from "../../modules/core-aniyomi"

export type HostNativeModule = CoreAniyomiNative & { holdHost(): Promise<number>; releaseHost(): Promise<number> }

// One answer of the host: the JSON it sent, or the kind and reason of the failure
export type HostResult = { ok: true; json: string; filePath: string | null } | { ok: false; kind: HostErrorKind; message: string }

/** The start of the core's message when the probe load finds the package not compatible; the class name follows */
export const INCOMPATIBLE_PREFIX = "incompatible with this app version: "

/** The start of the core's message when an update failed and the old version is installed again; the reason follows */
export const UPDATE_KEPT_PREFIX = "update failed, the old version stays: "
