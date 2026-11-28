// Kinds of host failures (Aniyomi plan section 5, plus "host" from 10.1 b and "incompatible" from 10.4 3.5).
export type HostErrorKind =
    | "untrusted"
    | "lib-version"
    | "linkage"
    | "not-loaded"
    | "timeout"
    | "crashed"
    | "cloudflare"
    | "http"
    | "unsupported"
    | "source"
    | "host"
    | "incompatible"

// The native module CoreAniyomi (modules/core-aniyomi, typed in its index.ts)
export type { CoreAniyomiNative as HostNativeModule } from "../../modules/core-aniyomi"

// One answer of the host: the JSON it sent, or the kind and reason of the failure
export type HostResult = { ok: true; json: string; filePath: string | null } | { ok: false; kind: HostErrorKind; message: string }
