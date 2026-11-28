// The decisions of the extensions screen's section (ui/extensions-section.tsx), kept apart so the tests reach them.
import type { Translate } from "@/lib/app-language"

import type { HostState, RepoPreview } from "../core/routes"
import type { StoredRepo } from "../core/store"

export type StateBody = { enabled: boolean; acknowledged?: boolean }

/** Turning on shows the warning once (until it was confirmed); turning off and turning on again go straight through */
export function switchStep(next: boolean, acknowledged: boolean): { kind: "warn" } | { kind: "set"; body: StateBody } {
    if (!next) return { kind: "set", body: { enabled: false } }
    if (!acknowledged) return { kind: "warn" }
    return { kind: "set", body: { enabled: true, acknowledged: true } }
}

/** The warning was confirmed: on, and remembered */
export function confirmBody(): StateBody {
    return { enabled: true, acknowledged: true }
}

/** No host in this build (or not on this device): no section */
export function sectionShown(state: HostState | undefined): boolean {
    return state?.available === true
}

/** Saving takes the fingerprint the preview showed, so a key that changed in between is refused */
export function saveBody(preview: RepoPreview): { url: string; fingerprint: string } {
    return { url: preview.url, fingerprint: preview.fingerprint }
}

/** The address a repo was added with (core/routes.ts addressOf) */
export function repoAddress(repo: Pick<StoredRepo, "baseUrl" | "format">): string {
    return repo.format === "legacy" ? `${repo.baseUrl}/index.min.json` : repo.baseUrl
}

/** A blocked repo (its key changed) can be trusted again or removed; any other only removed */
export function repoActions(repo: Pick<StoredRepo, "blocked">): ("retrust" | "remove")[] {
    return repo.blocked ? ["retrust", "remove"] : ["remove"]
}

/** The fingerprint in groups of four, easier to compare by eye */
export function formatFingerprint(fingerprint: string): string {
    return (fingerprint.replace(/[^0-9a-f]/gi, "").toUpperCase().match(/.{1,4}/g) ?? []).join(" ")
}

export function hostOf(url: string): string {
    const match = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(url.trim())
    return match ? match[1] : url
}

/** The reason under the address field for an answer the screen can name */
export function previewProblem(status: number | undefined, t: Translate): string | undefined {
    if (status === 409) return t("This repo is already added.", "Dieses Repo ist schon hinzugefügt.")
    if (status === 422 || status === 400) return t("No repo found at this address.", "Unter dieser Adresse ist kein Repo.")
    if (status === 503) return t("This device cannot run APK extensions.", "Dieses Gerät kann keine APK-Erweiterungen ausführen.")
    return undefined
}
