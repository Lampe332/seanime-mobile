import { beforeEach, describe, expect, it, vi } from "vitest"
import { type AppLanguage } from "@/lib/app-language"
import { coreErrorText } from "./core-error-text"

const state = vi.hoisted(() => ({ language: "en" }))

// tr() reads the stored app language; the test picks it
vi.mock("@/lib/app-language", async importActual => {
    const actual = await importActual<typeof import("@/lib/app-language")>()
    return { ...actual, tr: (en: string, de: string) => actual.translate(state.language as AppLanguage, en, de) }
})

describe("coreErrorText", () => {
    beforeEach(() => { state.language = "en" })

    it("words the common core errors in the app language", () => {
        state.language = "de"
        expect(coreErrorText("not logged in to AniList")).toBe("Nicht bei AniList angemeldet")
        expect(coreErrorText("no file of the torrent fits episode 7")).toBe("Keine Datei des Torrents passt zu Folge 7")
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
        expect(coreErrorText("aniworld: findEpisodeServer took too long")).toBe("aniworld: Die Quelle hat zu lange gebraucht")
        expect(coreErrorText("aniworld: findEpisodes failed: HTTP 503: x")).toBe("aniworld: Die Quelle meldet einen Fehler: HTTP 503: x")
        expect(coreErrorText("aniworld: getVideoList failed (http): HTTP 503")).toBe("aniworld: Die Quelle meldet einen Fehler: HTTP 503")
        expect(coreErrorText("aniworld: episode 7 not found")).toBe("aniworld: Folge 7 nicht gefunden")
        expect(coreErrorText("aniworld: no video sources found for episode 7")).toBe("aniworld: Keine Videoquelle für Folge 7 gefunden")
        expect(coreErrorText("the torrent's file list did not come within 60 s: no peer was reached (0 peers, 0 seeds). Another torrent with more seeders may start."))
            .toBe("Die Dateiliste des Torrents kam nicht innerhalb von 60 Sekunden, niemand war erreichbar. Ein Torrent mit mehr Seedern startet eher.")
        expect(coreErrorText("debrid: Provider not set")).toBe("Kein Debrid-Dienst eingerichtet")
        expect(coreErrorText("debrid: TorBox refused the API key")).toBe("TorBox hat den API-Schlüssel abgelehnt")
        expect(coreErrorText("debrid: Real-Debrid refused the API key (bad_token)")).toBe("Real-Debrid hat den API-Schlüssel abgelehnt (bad_token)")
        expect(coreErrorText("debrid: Real-Debrid could not be reached (Network request failed)")).toBe("Real-Debrid ist nicht erreichbar")
        expect(coreErrorText("This episode is no longer on the Plex server")).toBe("Diese Folge ist nicht mehr auf dem Plex-Server")
        expect(coreErrorText("Waiting for the debrid service…")).toBe("Warten auf den Debrid-Dienst…")
    })

    it("keeps English and unknown errors as they are", () => {
        expect(coreErrorText("not logged in to AniList")).toBe("not logged in to AniList")
        state.language = "fr"
        expect(coreErrorText("mediaId is required")).toBe("mediaId is required")
    })
})
