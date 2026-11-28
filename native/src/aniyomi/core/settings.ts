// geschrieben nach: Aniyomi-Plan 10.4 Phase 3 (3.1 Einstellungen), 11.4 (auch Manga-Quellen)
// The settings of an installed source as the host reads them from its preference screen: the list, and one value written.
// Every value is checked against the setting's kind (and its entries) before it reaches the host.
import { CoreError } from "@/core/errors"

import type { HostClient } from "../client"
import type { HostErrorKind } from "../types"

export type PreferenceKind = "list" | "text" | "switch" | "multi" | "check"
export type PreferenceValue = string | boolean | string[]
export type HostPreference = { key: string; type: PreferenceKind; title: string; summary?: string; value: PreferenceValue; entries?: string[]; entryValues?: string[] }

export const PREFERENCES_MS = 30_000
const KINDS = new Set<string>(["list", "text", "switch", "multi", "check"])

function strings(value: unknown): string[] | undefined {
    return Array.isArray(value) && value.every(item => typeof item === "string") ? (value as string[]) : undefined
}

/** The value as the setting takes it, null when it is none of its values */
export function valueFor(pref: HostPreference, raw: unknown): PreferenceValue | null {
    switch (pref.type) {
        case "list":
            return typeof raw === "string" && (pref.entryValues ?? []).includes(raw) ? raw : null
        case "text":
            return typeof raw === "string" ? raw : null
        case "switch":
        case "check":
            return typeof raw === "boolean" ? raw : null
        case "multi": {
            const list = strings(raw)
            if (!list || !list.every(item => (pref.entryValues ?? []).includes(item))) return null
            return [...new Set(list)]
        }
    }
}

/** One entry of the host's "preferences" answer; null for an unknown kind or a list without its entries */
export function preferenceOfWire(value: unknown): HostPreference | null {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null
    const raw = value as Record<string, unknown>
    if (typeof raw.key !== "string" || !raw.key || typeof raw.type !== "string" || !KINDS.has(raw.type)) return null
    const type = raw.type as PreferenceKind
    const pref: HostPreference = { key: raw.key, type, title: typeof raw.title === "string" && raw.title ? raw.title : raw.key, value: "" }
    if (typeof raw.summary === "string" && raw.summary) pref.summary = raw.summary
    if (type === "list" || type === "multi") {
        const entries = strings(raw.entries)
        const entryValues = strings(raw.entryValues)
        if (!entries || !entryValues || entries.length !== entryValues.length) return null
        pref.entries = entries
        pref.entryValues = entryValues
    }
    pref.value = valueFor(pref, raw.value) ?? (type === "switch" || type === "check" ? false : type === "multi" ? [] : "")
    return pref
}

function failure(what: string, kind: HostErrorKind, message: string): CoreError {
    const status = kind === "incompatible" ? 422 : kind === "not-loaded" ? 404 : kind === "unsupported" ? 400 : 502
    return new CoreError(`${what}: ${kind}${message ? ` (${message})` : ""}`, status)
}

function parsed(json: string, what: string): unknown {
    try {
        return JSON.parse(json)
    } catch {
        throw new CoreError(`${what}: no JSON from the host`, 502)
    }
}

let calls = 0

export async function readPreferences(host: Pick<HostClient, "call">, sourceId: string): Promise<HostPreference[]> {
    const result = await host.call(`settings-${++calls}`, sourceId, "preferences", "{}", PREFERENCES_MS)
    if (!result.ok) throw failure("preferences", result.kind, result.message)
    const answer = parsed(result.json, "preferences")
    if (!Array.isArray(answer)) throw new CoreError("preferences: the host's answer is no list", 502)
    return answer.map(preferenceOfWire).filter((pref): pref is HostPreference => pref !== null)
}

/** Writes one setting after checking the value against the source's current list; the value the host saved */
export async function writePreference(host: Pick<HostClient, "call">, sourceId: string, key: string, value: unknown): Promise<{ key: string; value: PreferenceValue }> {
    const pref = (await readPreferences(host, sourceId)).find(item => item.key === key)
    if (!pref) throw new CoreError(`the source has no setting ${key}`, 404)
    const checked = valueFor(pref, value)
    if (checked === null) throw new CoreError(`${key}: not a value of this setting`, 400)
    const result = await host.call(`settings-${++calls}`, sourceId, "setPreference", JSON.stringify({ key, value: checked }), PREFERENCES_MS)
    if (!result.ok) throw failure("setPreference", result.kind, result.message)
    const answer = parsed(result.json, "setPreference") as { ok?: unknown; value?: unknown } | null
    if (answer?.ok !== true) throw new CoreError(`setPreference: the host did not save ${key}`, 502)
    return { key, value: valueFor(pref, answer.value) ?? checked }
}
