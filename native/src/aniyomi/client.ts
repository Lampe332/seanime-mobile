// The app's client for the extension host (Aniyomi plan 10.1): every answer of the native module becomes a HostResult.
import type { HostErrorKind, HostNativeModule, HostResult } from "./types"

const KINDS = new Set<string>(["untrusted", "lib-version", "linkage", "not-loaded", "timeout", "crashed", "restarted", "cloudflare", "http", "unsupported", "source", "host", "incompatible"])

function kindOf(kind: unknown): HostErrorKind {
    return typeof kind === "string" && KINDS.has(kind) ? (kind as HostErrorKind) : "host"
}

/** `load`/`inspect`/`install` answer with JSON; a failure is {kind, message} (an archive also has `kind`, anime/manga, but always `pkg`) */
export function hostAnswer(text: string): HostResult {
    let parsed: unknown
    try {
        parsed = JSON.parse(text)
    } catch {
        return { ok: false, kind: "host", message: `no JSON from the host: ${text.slice(0, 120)}` }
    }
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) && "kind" in parsed && "message" in parsed && !("pkg" in parsed)) {
        const failure = parsed as { kind: unknown; message?: unknown }
        return { ok: false, kind: kindOf(failure.kind), message: typeof failure.message === "string" ? failure.message : "" }
    }
    return { ok: true, json: text, filePath: null }
}

export type HostClient = {
    load(apkPath: string, expectedPkg: string, pinnedFingerprint: string): Promise<HostResult>
    /** timeoutMs > 0: no answer in time ends the call with "timeout" and the host process */
    call(callId: string, sourceId: string, method: string, argsJson: string, timeoutMs: number): Promise<HostResult>
    cancel(callId: string): Promise<void>
    unload(pkg: string): Promise<void>
    inspect(path: string): Promise<HostResult>
    /** pin check (package, certificate fingerprint), then a read-only copy in the app files */
    install(path: string, expectedPkg: string, pinnedFingerprint: string): Promise<HostResult>
    /** unloads the package and deletes its read-only copies; the number of files deleted */
    removeCopy(pkg: string): Promise<number>
}

export function createHostClient(native: HostNativeModule): HostClient {
    return {
        load: async (apkPath, expectedPkg, pinnedFingerprint) => hostAnswer(await native.load(apkPath, expectedPkg, pinnedFingerprint)),
        call: async (callId, sourceId, method, argsJson, timeoutMs) => {
            const answer = await native.call(callId, sourceId, method, argsJson, timeoutMs)
            if (answer.kind) return { ok: false, kind: kindOf(answer.kind), message: answer.message ?? "" }
            return { ok: true, json: answer.json ?? "", filePath: answer.filePath ?? null }
        },
        cancel: callId => native.cancel(callId),
        unload: pkg => native.unload(pkg),
        inspect: async path => hostAnswer(await native.inspect(path)),
        install: async (path, expectedPkg, pinnedFingerprint) => hostAnswer(await native.install(path, expectedPkg, pinnedFingerprint)),
        removeCopy: pkg => native.removeCopy(pkg),
    }
}
