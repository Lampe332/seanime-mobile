// geschrieben nach: Bauplan MAL Teil A, S5 (Settings, Login-Ablauf, Rücksprung); Muster settings-trackers.ts
import type { ListService, MalStatus, MalUnmatchedTitle } from "@/api/hooks/mal.hooks"
import { plural, type Translate } from "@/lib/language/app-language"
import { APP_VARIANT } from "@/lib/app-variant"
import type { TrackerRowState } from "@/features/settings/logic/settings-trackers"

/*
 * Logic of the list service and the MyAnimeList group on Settings › Tracking services without React: the way back into
 * the app, the row's state, which service can be chosen, the questions before switching and the texts of failed sign-ins.
 */

export const LIST_SERVICE_NAMES: Record<ListService, string> = { anilist: "AniList", mal: "MyAnimeList" }

/** The address MyAnimeList sends the browser back to: the build's own scheme (app-variants.json), never another build's */
export function malRedirectUri(scheme: string = APP_VARIANT.scheme): string {
    return `${scheme}://auth/mal`
}

/** The core did not answer yet or failed: nothing usable, AniList stays */
export function malFallback(): MalStatus {
    return { available: false, connected: false, signedOut: false, username: null, listService: "anilist", unmatched: 0, waiting: 0 }
}

export function malRowState(status: MalStatus): TrackerRowState {
    if (!status.available) return "unavailable"
    if (status.connected) return "connected"
    if (status.signedOut) return "signedOut"
    return "notConnected"
}

/** AniList always; MyAnimeList only once it is connected */
export function listServiceChoosable(status: MalStatus, service: ListService): boolean {
    if (service === "anilist") return true
    return status.available && status.connected
}

/** The choice is locked while there is nothing to switch to: MyAnimeList not connected and AniList chosen */
export function listServiceLocked(status: MalStatus): boolean {
    return status.listService === "anilist" && !listServiceChoosable(status, "mal")
}

/** The question before switching: which lists the app then shows and that the other list stays as it is */
export function switchText(t: Translate, to: ListService): string {
    if (to === "mal") return t(
        "Home, My lists, Continue watching and Missed sequels then show your MyAnimeList lists, and your changes go to MyAnimeList. Your AniList list stays as it is. Titles that are not on AniList are left out.",
        "Startseite, Meine Listen, Weiterschauen und Verpasste Fortsetzungen zeigen dann deine MyAnimeList-Listen, und deine Änderungen gehen an MyAnimeList. Deine AniList-Liste bleibt, wie sie ist. Titel, die es auf AniList nicht gibt, fehlen.",
    )
    return t(
        "Home, My lists, Continue watching and Missed sequels then show your AniList lists again, and your changes go to AniList. Your MyAnimeList list stays as it is.",
        "Startseite, Meine Listen, Weiterschauen und Verpasste Fortsetzungen zeigen dann wieder deine AniList-Listen, und deine Änderungen gehen an AniList. Deine MyAnimeList-Liste bleibt, wie sie ist.",
    )
}

export function switchTitle(t: Translate, to: ListService): string {
    return t("Use {0} for your lists?", "{0} für deine Listen nutzen?").replace("{0}", LIST_SERVICE_NAMES[to])
}

/** The changes still waiting for the old service from a 409 `{ waiting }`; null for any other failure */
export function waitingOf(error: unknown): number | null {
    const response = (error as { response?: { status?: unknown, data?: { waiting?: unknown } } } | null)?.response
    if (response?.status !== 409) return null
    const waiting = response.data?.waiting
    return typeof waiting === "number" && waiting > 0 ? waiting : null
}

export function discardText(t: Translate, waiting: number): string {
    return plural(t, waiting,
        ["1 change is not sent yet. Switch and discard it?", "{0} changes are not sent yet. Switch and discard them?"],
        ["1 Änderung ist noch nicht gesendet. Wechseln und verwerfen?", "{0} Änderungen sind noch nicht gesendet. Wechseln und verwerfen?"])
}

export function unmatchedLabel(t: Translate, unmatched: number): string {
    return plural(t, unmatched, ["1 title is not on AniList", "{0} titles are not on AniList"], ["1 Titel ist nicht auf AniList", "{0} Titel sind nicht auf AniList"])
}

/** The title's own page on MyAnimeList */
export function malPageOf(title: Pick<MalUnmatchedTitle, "malId" | "kind">): string {
    return `https://myanimelist.net/${title.kind === "MANGA" ? "manga" : "anime"}/${title.malId}`
}

/** The core's English sentence of a failed call (core-switch.ts puts it into `response.data.error`) */
export function coreMessageOf(error: unknown): string {
    const failure = error as { response?: { data?: { error?: unknown } }, message?: unknown } | null
    const said = failure?.response?.data?.error
    if (typeof said === "string" && said) return said
    return typeof failure?.message === "string" ? failure.message : ""
}

/** The core's answer status of a failed call */
export const statusOf = (error: unknown) => (error as { response?: { status?: unknown } } | null)?.response?.status

/** Connect failed before the browser opened */
export function malStartFailureText(t: Translate, error: unknown): string {
    if (statusOf(error) === 503) return t("Not available in this version of the app", "In dieser App-Version nicht verfügbar")
    return t("The sign-in could not be started. Try again.", "Die Anmeldung konnte nicht gestartet werden. Versuch es noch einmal.")
}

/** A link back that belongs to no started sign-in: the core refused it, nothing changed */
export function malLinkWithoutSignIn(error: unknown): boolean {
    return coreMessageOf(error) === "no sign-in to MyAnimeList was started"
}

/** The way back failed: the core's sentence in the app's language */
export function malFinishFailureText(t: Translate, error: unknown): string {
    const message = coreMessageOf(error)
    if (message === "The sign-in on MyAnimeList was cancelled") return t("The sign-in on MyAnimeList was cancelled.", "Die Anmeldung bei MyAnimeList wurde abgebrochen.")
    if (message === "MyAnimeList could not be reached, please try again") return t("MyAnimeList could not be reached. Try again.", "MyAnimeList ist nicht erreichbar. Versuch es noch einmal.")
    if (message === "the sign-in took longer than 10 minutes, please start it again") return t("The sign-in took longer than 10 minutes. Connect again.", "Die Anmeldung hat länger als 10 Minuten gedauert. Verbinde dich neu.")
    if (message === "MyAnimeList is not available in this build") return t("Not available in this version of the app", "In dieser App-Version nicht verfügbar")
    if (malLinkWithoutSignIn(error)) return t("No sign-in to MyAnimeList was started.", "Es wurde keine Anmeldung bei MyAnimeList gestartet.")
    return t("The sign-in to MyAnimeList failed. Connect again.", "Die Anmeldung bei MyAnimeList ist fehlgeschlagen. Verbinde dich neu.")
}
