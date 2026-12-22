import { coreErrorText } from "@/api/client/core-error-text"
import type { Translate } from "@/lib/app-language"

/** A change AniList or MyAnimeList refused after it had waited (core/anilist/changes.ts), with the reason behind it */
const REFUSED = /^(AniList|MyAnimeList) did not take a change that waited: ([\s\S]*)$/

/**
 * The server's Nakama messages and the core's list messages in the app's language and in words a phone user can act on; others as they come
 * (web misc-events.listeners.ts phoneToastText, fix cbddc39: the host's toasts in the app's language).
 */
export function phoneToastText(message: string, t: Translate): string {
    switch (message) {
        case "Sending stream to player...":
            return t("Sending stream to player…", "Stream wird an den Player gesendet …")
        case "Failed to connect to Nakama host after multiple attempts.":
            return t("Can't reach the Nakama host. The app keeps trying once a minute.",
                "Der Nakama-Host ist nicht erreichbar. Die App versucht es jede Minute weiter.")
        case "AniList cannot be reached. The change is kept on this device and sent later.":
            return t("AniList cannot be reached. The change is kept on this device and sent later.",
                "AniList ist nicht erreichbar. Die Änderung bleibt auf diesem Gerät und wird später gesendet.")
        case "MyAnimeList cannot be reached. The change is kept on this device and sent later.":
            return t("MyAnimeList cannot be reached. The change is kept on this device and sent later.",
                "MyAnimeList ist nicht erreichbar. Die Änderung bleibt auf diesem Gerät und wird später gesendet.")
        case "This title is not on MyAnimeList":
            return t("This title is not on MyAnimeList", "Diesen Titel gibt es nicht auf MyAnimeList")
        case "This title is no longer on MyAnimeList":
            return t("This title is no longer on MyAnimeList", "Diesen Titel gibt es nicht mehr auf MyAnimeList")
        case "the change was made with another AniList account":
            return t("the change was made with another AniList account", "Die Änderung stammt von einem anderen AniList-Konto")
        case "this title is not known on this device yet; open it once with a network":
            return t("This title isn't saved on this device yet. Open it once while you're online.",
                "Dieser Titel ist noch nicht auf diesem Gerät gespeichert. Öffne ihn einmal, während du online bist.")
    }
    const refused = REFUSED.exec(message)
    if (refused) {
        const known = phoneToastText(refused[2]!, t)
        const service = refused[1]!, reason = known === refused[2] ? coreErrorText(known) : known
        return t(`${service} rejected a pending change: ${reason}`, `${service} hat eine ausstehende Änderung abgelehnt: ${reason}`)
    }
    return message
}
