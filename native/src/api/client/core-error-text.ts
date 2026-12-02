import { tr } from "@/lib/app-language"
import { compileCatalog, translateText } from "@/lib/i18n/catalog"

/**
 * German for the errors of the core (CoreError, AnilistFailure) that people see most, so a failed request toasts in the
 * app language. scripts/i18n-extract.mjs takes the property names as catalog keys; {0}, {1} stand for the parts the core
 * fills in. Errors not listed here stay English.
 */
const CORE_ERRORS_DE: Record<string, string> = {
    "not logged in to AniList": "Nicht bei AniList angemeldet",
    "AniList could not be reached": "AniList ist nicht erreichbar",
    "AniList's answer could not be read": "Die Antwort von AniList ließ sich nicht lesen",
    "AniList's rate limit is reached": "Das Anfragelimit von AniList ist erreicht",
    "cache-only mode is on, AniList is not asked": "Der Nur-Cache-Modus ist an, AniList wird nicht gefragt",
    "Not Found.": "Nicht gefunden.",
    "extension not found": "Erweiterung nicht gefunden",
    "manga not found": "Manga nicht gefunden",
    "no torrent chosen": "Kein Torrent gewählt",
    "no library folder is set": "Kein Bibliotheksordner festgelegt",
    "downloads are not available here": "Downloads sind hier nicht verfügbar",
    "DLNA is not available here": "DLNA ist hier nicht verfügbar",
    "the secured storage is not available here": "Der sichere Speicher ist hier nicht verfügbar",
    "debrid: the stream was cancelled": "Debrid: Der Stream wurde abgebrochen",
    "the torrent has neither a magnet link nor an info hash, and its provider gave none": "Der Torrent hat weder Magnet-Link noch Info-Hash, und sein Anbieter liefert keinen",
    "no file of the torrent fits episode {0}": "Keine Datei des Torrents passt zu Folge {0}",
    "auto select found no torrent for episode {0} ({1} looked at)": "Die automatische Auswahl fand keinen Torrent für Folge {0} ({1} geprüft)",
    "{0}: no matching entry found, choose one by hand": "{0}: Kein passender Eintrag gefunden, wähle einen von Hand",
    "{0}: this source is behind a Cloudflare check that could not be passed. Try again later.": "{0}: Diese Quelle steckt hinter einer Cloudflare-Prüfung, die nicht bestanden wurde. Versuch es später noch einmal.",
    "torrent provider not found: {0}": "Torrent-Anbieter nicht gefunden: {0}",
    "online stream provider not found: {0}": "Online-Stream-Anbieter nicht gefunden: {0}",
    "manga provider not found: {0}": "Manga-Anbieter nicht gefunden: {0}",
    "the torrent stopped: {0}": "Der Torrent wurde gestoppt: {0}",
    "the backup was made by a newer app version ({0}); update the app first": "Die Sicherung stammt von einer neueren App-Version ({0}), aktualisiere zuerst die App",
    "this file is not a backup of the app (not JSON)": "Diese Datei ist keine Sicherung der App (kein JSON)",
    "this file is not a backup of the app": "Diese Datei ist keine Sicherung der App",
    "the backup has no valid format version": "Die Sicherung hat keine gültige Formatversion",
    "the backup's tables are broken": "Die Tabellen der Sicherung sind beschädigt",
    "the backup's part \"{0}\" is broken": "Der Teil „{0}“ der Sicherung ist beschädigt",
    "Nakama is turned off": "Nakama ist ausgeschaltet",
    "No Nakama host is set up": "Kein Nakama-Host eingerichtet",
    "The Nakama passcode is missing": "Das Nakama-Passwort fehlt",
    "1 file could not be deleted": "1 Datei konnte nicht gelöscht werden",
    "{0} files could not be deleted": "{0} Dateien konnten nicht gelöscht werden",
    "This addon is already added": "Dieses Addon ist schon hinzugefügt",
    "This addon is off or removed": "Dieses Addon ist ausgeschaltet oder entfernt",
    "The addon could not be reached": "Das Addon war nicht erreichbar",
    "The addon's answer is not valid": "Die Antwort des Addons ist ungültig",
    "The addon's answer is too large": "Die Antwort des Addons ist zu groß",
    "The addon answered with status {0}": "Das Addon hat mit Status {0} geantwortet",
    "The addon's manifest is not valid": "Das Manifest des Addons ist ungültig",
    "Stream addons do not support this title": "Stream-Addons unterstützen diesen Titel nicht",
    "This file is not a MyAnimeList XML export.": "Diese Datei ist kein MyAnimeList-XML-Export.",
    "This file is damaged: an entry is not closed.": "Diese Datei ist beschädigt: ein Eintrag ist nicht geschlossen.",
    "This file holds a {0} list; import it as {1}.": "Diese Datei enthält eine {0}-Liste; importiere sie als {1}.",
    "This .gz file could not be unpacked.": "Diese .gz-Datei konnte nicht entpackt werden.",
    "This file is gzipped; unpack it first.": "Diese Datei ist gepackt; entpacke sie zuerst.",
    "Your list is not loaded on this device yet. Open it once, then import again.": "Deine Liste ist auf diesem Gerät noch nicht geladen. Öffne sie einmal und importiere dann noch mal.",
}

const german = compileCatalog(CORE_ERRORS_DE, "de")

/** A core error's text in the app language, English when the table does not have it. */
export function coreErrorText(message: string): string {
    return tr(message, translateText(german, message))
}
