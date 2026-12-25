import { beforeEach, describe, expect, it, vi } from "vitest"
import { type AppLanguage } from "@/lib/language/app-language"
import { coreErrorText, failureText } from "./core-error-text"

const state = vi.hoisted(() => ({ language: "en" }))

// tr() reads the stored app language; the test picks it
vi.mock("@/lib/language/app-language", async importActual => {
    const actual = await importActual<typeof import("@/lib/language/app-language")>()
    return { ...actual, tr: (en: string, de: string) => actual.translate(state.language as AppLanguage, en, de) }
})

describe("coreErrorText", () => {
    beforeEach(() => { state.language = "en" })

    it("words the common core errors in the app language", () => {
        state.language = "de"
        expect(coreErrorText("not logged in to AniList")).toBe("Du bist nicht bei AniList angemeldet")
        expect(coreErrorText("no file of the torrent fits episode 7")).toBe("In diesem Torrent ist keine Datei für Folge 7. Wähle einen anderen Torrent.")
        state.language = "ru"
        expect(coreErrorText("not logged in to AniList")).toBe("Вход в AniList не выполнен")
        state.language = "zh-Hans"
        expect(coreErrorText("manga provider not found: weebcentral")).toBe("未找到漫画提供方：weebcentral")
    })

    it("words the failed file deletion in the app language, one file and several", () => {
        state.language = "de"
        expect(coreErrorText("1 file could not be deleted")).toBe("1 Datei konnte nicht gelöscht werden")
        expect(coreErrorText("3 files could not be deleted")).toBe("3 Dateien konnten nicht gelöscht werden")
        state.language = "ru"
        expect(coreErrorText("5 files could not be deleted")).toBe("Не удалось удалить файлы: 5")
        state.language = "en"
        expect(coreErrorText("2 files could not be deleted")).toBe("2 files could not be deleted")
    })

    it("words the errors of sources, torrents, debrid and media servers without technical parts", () => {
        state.language = "de"
        expect(coreErrorText("aniworld: findEpisodeServer took too long")).toBe("aniworld: Die Quelle hat zu lange gebraucht. Versuch es noch einmal oder wähle eine andere Quelle.")
        expect(coreErrorText("aniworld: findEpisodes failed: HTTP 503: x")).toBe("aniworld: Die Quelle meldet einen Fehler. Versuch es später noch einmal oder wähle eine andere Quelle.")
        expect(coreErrorText("aniworld: getVideoList failed (http): HTTP 503")).toBe("aniworld: Die Quelle meldet einen Fehler. Versuch es später noch einmal oder wähle eine andere Quelle.")
        expect(coreErrorText("aniworld: episode 7 not found")).toBe("aniworld: Folge 7 nicht gefunden")
        expect(coreErrorText("aniworld: no video sources found for episode 7")).toBe("aniworld: Keine Videoquelle für Folge 7 gefunden")
        expect(coreErrorText("the torrent's file list did not come within 60 s: no peer was reached (0 peers, 0 seeds). Another torrent with more seeders may start."))
            .toBe("Diesen Torrent teilt gerade niemand. Wähle einen mit mehr Seedern.")
        expect(coreErrorText("debrid: Provider not set")).toBe("Kein Debrid-Dienst eingerichtet")
        expect(coreErrorText("debrid: TorBox refused the API key")).toBe("TorBox hat den API-Schlüssel abgelehnt. Prüfe ihn in den Einstellungen.")
        expect(coreErrorText("debrid: Real-Debrid refused the API key (bad_token)")).toBe("Real-Debrid hat den API-Schlüssel abgelehnt (bad_token). Prüfe ihn in den Einstellungen.")
        expect(coreErrorText("debrid: Real-Debrid could not be reached (Network request failed)")).toBe("Real-Debrid ist nicht erreichbar. Versuch es noch einmal.")
        expect(coreErrorText("This episode is no longer on the Plex server")).toBe("Diese Folge ist nicht mehr auf dem Plex-Server")
        expect(coreErrorText("Waiting for the debrid service…")).toBe("Warten auf den Debrid-Dienst …")
    })

    it("words technical errors in plain English too", () => {
        expect(coreErrorText("not logged in to AniList")).toBe("Not logged in to AniList")
        expect(coreErrorText("aniworld: findEpisodes failed: TypeError: x is undefined")).toBe("aniworld: The source reported an error. Try again later or choose another source.")
        expect(coreErrorText("debrid: TorBox: HTTP 503")).toBe("TorBox is having problems right now. Try again later.")
        expect(coreErrorText("debrid: TorBox could not load the torrent")).toBe("TorBox could not load the torrent")
        expect(coreErrorText("AniList answered 502")).toBe("AniList is having problems right now. Try again later.")
        expect(coreErrorText("no torrent provider is installed")).toBe("No torrent source is installed. Add one under Extensions.")
    })

    it("gives the general text for technical errors nobody listed", () => {
        for (const raw of ["mediaId is required", "Cannot read property 'x' of undefined", "Unexpected end: https://example.com/a", "{\"code\":1}"]) {
            expect(coreErrorText(raw)).toBe("That did not work. Try again.")
        }
        state.language = "de"
        expect(coreErrorText("mediaId is required")).toBe("Das hat nicht geklappt. Versuch es noch einmal.")
    })

    it("keeps the app's own sentences, loading texts and empty texts", () => {
        expect(coreErrorText("")).toBe("")
        expect(coreErrorText("The stream stopped early.")).toBe("The stream stopped early.")
        expect(coreErrorText("Loading something else…")).toBe("Loading something else…")
    })
})

describe("failureText", () => {
    beforeEach(() => { state.language = "en" })

    it("shows known errors and finished sentences, the general text for the rest", () => {
        expect(failureText("extension not found")).toBe("Extension not found")
        expect(failureText("The score raw must be an integer.")).toBe("The score raw must be an integer.")
        expect(failureText("invalid id")).toBe("That did not work. Try again.")
        expect(failureText("TypeError: x is not a function.")).toBe("That did not work. Try again.")
        state.language = "de"
        expect(failureText("a scan is already running")).toBe("Die Bibliothek wird gerade schon durchsucht")
        expect(failureText("invalid id")).toBe("Das hat nicht geklappt. Versuch es noch einmal.")
    })
})
