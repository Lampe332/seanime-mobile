// The app's client for the extension host (Aniyomi plan 10.1): every answer of the native module becomes a HostResult.
import { logger } from "@/lib/helpers/debug"

import type { HostErrorKind, HostNativeModule, HostResult } from "./types"

const KINDS = new Set<string>(["untrusted", "lib-version", "linkage", "not-loaded", "timeout", "crashed", "cloudflare", "http", "unsupported", "source", "host", "incompatible"])

function kindOf(kind: unknown): HostErrorKind {
    return typeof kind === "string" && KINDS.has(kind) ? (kind as HostErrorKind) : "host"
}

/** `load`/`inspect`/`copyExtension` answer with JSON; an object with `kind` is a failure */
export function hostAnswer(text: string): HostResult {
    let parsed: unknown
    try {
        parsed = JSON.parse(text)
    } catch {
        return { ok: false, kind: "host", message: `no JSON from the host: ${text.slice(0, 120)}` }
    }
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) && "kind" in parsed) {
        const failure = parsed as { kind: unknown; message?: unknown }
        return { ok: false, kind: kindOf(failure.kind), message: typeof failure.message === "string" ? failure.message : "" }
    }
    return { ok: true, json: text, filePath: null }
}

export type HostClient = {
    load(apkPath: string, expectedPkg: string, pinnedFingerprint: string): Promise<HostResult>
    call(callId: string, sourceId: string, method: string, argsJson: string): Promise<HostResult>
    cancel(callId: string): Promise<void>
    unload(pkg: string): Promise<void>
    inspect(path: string): Promise<HostResult>
    copyExtension(path: string): Promise<HostResult>
}

export function createHostClient(native: HostNativeModule): HostClient {
    return {
        load: async (apkPath, expectedPkg, pinnedFingerprint) => hostAnswer(await native.load(apkPath, expectedPkg, pinnedFingerprint)),
        call: async (callId, sourceId, method, argsJson) => {
            const answer = await native.call(callId, sourceId, method, argsJson)
            if (answer.kind) return { ok: false, kind: kindOf(answer.kind), message: answer.message ?? "" }
            return { ok: true, json: answer.json ?? "", filePath: answer.filePath ?? null }
        },
        cancel: callId => native.cancel(callId),
        unload: pkg => native.unload(pkg),
        inspect: async path => hostAnswer(await native.inspect(path)),
        copyExtension: async path => hostAnswer(await native.copyExtension(path)),
    }
}

const log = (text: string) => logger("HostSelftest").info(text)

/** Test and scratch app only (core link): one `load` through the client, result in the log ([HostSelftest]) */
export async function runHostSelftestWith(client: HostClient | null): Promise<void> {
    if (!client) {
        log("failed kind=host message=module missing")
        return
    }
    try {
        const result = await client.load("/nonexistent/selftest.apk", "selftest", "")
        log(result.ok ? `load ok ${result.json.slice(0, 200)}` : `failed kind=${result.kind} message=${result.message}`)
    } catch (error) {
        log(`failed kind=host message=${error instanceof Error ? error.message : String(error)}`)
    }
}
