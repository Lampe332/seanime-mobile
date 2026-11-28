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

// The native module CoreAniyomi (modules/core-aniyomi). Its functions arrive with the module itself.
export type HostNativeModule = object
