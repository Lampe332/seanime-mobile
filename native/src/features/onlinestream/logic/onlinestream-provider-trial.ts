/**
 * Time limits of the online stream (use-onlinestream-auto-provider-cycler):
 * - PROVIDER_TIMEOUT_MS: how long a provider may take to answer (episode list, episode source, a forced source refresh).
 * - PLAYBACK_TIMEOUT_MS: how long a stream handed to the player may take to answer (first metadata) before it counts as
 *   broken. Measured from the moment the URL reaches the player, after the provider answered, so the two never overlap.
 *   It is longer because an HLS stream through the server proxy needs the playlist, the variant and the first segment.
 */
import { isStremioProvider } from "@/api/hooks/stremio.hooks"
import { ADDON_NOT_JSON, ADDON_TIMEOUT } from "@/core/stremio/client"
import { ADDON_NO_STREAMS, ADDON_NOT_SUPPORTED, ADDON_SAYS, ADDON_UNKNOWN_ANIME, ALL_IDS_TIMEOUT_MS } from "@/core/stremio/provider"
import type { Translate } from "@/lib/language/app-language"

export const PROVIDER_TIMEOUT_MS = 15_000
export const PLAYBACK_TIMEOUT_MS = 20_000

/**
 * The provider limit of `provider`. A stream addon has its own, longer limit in the core for all the IDs it is asked for (core/stremio/provider.ts); the
 * app waits a little longer than that, so the addon's own reason ("did not answer in time") reaches the page instead of
 * the cycler's timeout cutting in first.
 */
export function providerTimeoutMs(provider: string | null | undefined): number {
    return isStremioProvider(provider) ? ALL_IDS_TIMEOUT_MS + 5_000 : PROVIDER_TIMEOUT_MS
}

/**
 * What the page and the player show when the stream of the chosen server failed and nothing is left to try. The cycler's
 * reasons are internal ("playback timeout", "episode source error", "no video sources") or the player's own (an mpv
 * error); the user gets what went wrong in plain words and what to do.
 */
export function cyclerFailureText(reason: string, t: Translate): string {
    if (/timeout/i.test(reason)) {
        return t("The stream did not start in time. Try another server or source.", "Der Stream ist nicht rechtzeitig gestartet. Probiere einen anderen Server oder eine andere Quelle.")
    }
    if (reason === "episode source error") {
        return t("The source could not load this episode. Try another server or source.", "Die Quelle konnte diese Folge nicht laden. Probiere einen anderen Server oder eine andere Quelle.")
    }
    if (reason === "no video sources") {
        return t("The source has no video for this episode. Try another server or source.", "Die Quelle hat kein Video für diese Folge. Probiere einen anderen Server oder eine andere Quelle.")
    }
    return t("This stream could not be played. Try another server or source.", "Dieser Stream ließ sich nicht abspielen. Probiere einen anderen Server oder eine andere Quelle.")
}

/** "Try all providers" ended without a provider that plays: the page's and the player's text. */
export function noWorkingProviderText(t: Translate): string {
    return t("No working source found", "Keine funktionierende Quelle gefunden")
}

/** The toast when "Try all providers" has nothing to try. */
export function noProvidersText(dubbed: boolean, t: Translate): string {
    return dubbed ? t("No sources with a dub available", "Keine Quelle mit Dub verfügbar") : t("No sources available", "Keine Quelle verfügbar")
}

export function shouldRecoverStartup(currentTime: number) {
    return currentTime < 1
}

export function getRefreshKey(provider: string | null, server: string | undefined, episodeNumber: number | null) {
    return `${provider ?? ""}:${server ?? ""}:${episodeNumber ?? ""}`
}

/** Stream addon answers a refresh only repeats (late, no streams, not valid, anime unknown, its own error): the cycler moves on at once */
const ADDON_ANSWERS_KEPT_ON_RELOAD = [ADDON_TIMEOUT, ADDON_NO_STREAMS, ADDON_NOT_JSON, ADDON_UNKNOWN_ANIME, ADDON_NOT_SUPPORTED]

/** Whether reloading the source cannot help: a stream addon's error of that kind. Extension providers always get the refresh. */
export function reloadCannotHelp(provider: string | null, errorText: string | null | undefined): boolean {
    return isStremioProvider(provider) && !!errorText
        && (ADDON_ANSWERS_KEPT_ON_RELOAD.includes(errorText) || errorText.startsWith(ADDON_SAYS))
}

/** Whether the cycler moves on without a refresh. An addon over its limit was asked for all its IDs: a refresh would only double the wait.
 *  The same goes for a stream that did not answer within the playback limit; "Try again" asks the source anew. */
export function sourceReloadSkipped(provider: string | null, reason: string, errorText: string | null | undefined): boolean {
    if (reason === "playback timeout") return true
    if (reason === "episode source timeout") return isStremioProvider(provider)
    return reason === "episode source error" && reloadCannotHelp(provider, errorText)
}

export function markSourceRefreshed(refreshed: Set<string>, key: string) {
    if (refreshed.has(key)) return false
    refreshed.add(key)
    return true
}

export function orderProviders(providers: { id: string }[], currentProvider: string | null) {
    const ids = providers.map(provider => provider.id)
    if (!currentProvider || !ids.includes(currentProvider)) return ids
    return [currentProvider, ...ids.filter(id => id !== currentProvider)]
}

/**
 * Whether a stream handed to the player has timed out. Only a stream that never answered has: one that loaded and waits
 * paused (the viewer paused it, or it is held back) is fine, and so is one whose position moved on.
 * The same rule holds while "Try all providers" runs; its own limit used to drop a working provider whose stream had
 * loaded but not started within 20 s of choosing the server.
 */
export function playbackTimedOut({ startedAt, playbackTime, streamReady }: { startedAt: number, playbackTime: number, streamReady: boolean }) {
    return playbackTime <= startedAt && !streamReady
}

type TrialServerStep = { kind: "exhausted" } | { kind: "keep" } | { kind: "select", server: string }

/**
 * "Try all providers": what the trial does once the candidate's source is in. Choosing another server clears the
 * stream URL until the page has built the new one. The server already chosen keeps its stream: the page builds a URL only
 * when the stream's key changes, and clearing it in the commit of the build left a working provider without a stream
 * until the playback limit (both tries ended in "playback timeout", then "No working providers found").
 */
export function trialServerStep(servers: string[], serverIndex: number, currentServer: string | undefined): TrialServerStep {
    const target = servers[serverIndex]
    if (!target) return { kind: "exhausted" }
    if (target === currentServer) return { kind: "keep" }
    return { kind: "select", server: target }
}

/**
 * A provider request with the provider limit: a source refresh that never answers would otherwise hold the cycler in
 * "refreshing" for good (every timer waits for it), so "Try all providers" would hang on that provider.
 */
export function withProviderTimeout<T>(request: Promise<T>, ms = PROVIDER_TIMEOUT_MS): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("provider timeout")), ms)
        request.then(value => {
            clearTimeout(timer)
            resolve(value)
        }, error => {
            clearTimeout(timer)
            reject(error)
        })
    })
}
