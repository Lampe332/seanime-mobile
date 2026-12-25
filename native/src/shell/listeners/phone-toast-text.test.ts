import { describe, expect, it } from "vitest"
import { phoneToastText } from "./phone-toast-text"

const de = (_en: string, de: string) => de
const en = (en: string) => en

describe("phoneToastText", () => {
    it("translates the Nakama host messages", () => {
        expect(phoneToastText("Sending stream to player...", de)).toBe("Stream wird an den Player gesendet …")
        expect(phoneToastText("Failed to connect to Nakama host after multiple attempts.", en)).toBe("Can't reach the Nakama host. The app keeps trying once a minute.")
    })
    it("translates the core's list messages", () => {
        expect(phoneToastText("AniList cannot be reached. The change is kept on this device and sent later.", de))
            .toBe("AniList ist nicht erreichbar. Die Änderung bleibt auf diesem Gerät und wird später gesendet.")
        expect(phoneToastText("This title is not on MyAnimeList", de)).toBe("Diesen Titel gibt es nicht auf MyAnimeList")
        expect(phoneToastText("this title is not known on this device yet; open it once with a network", de))
            .toBe("Dieser Titel ist noch nicht auf diesem Gerät gespeichert. Öffne ihn einmal, während du online bist.")
    })
    it("translates a refused change with its reason, an unknown reason as it comes", () => {
        const refused = "MyAnimeList did not take a change that waited: "
        expect(phoneToastText(refused + "This title is no longer on MyAnimeList", de))
            .toBe("MyAnimeList hat eine ausstehende Änderung abgelehnt: Diesen Titel gibt es nicht mehr auf MyAnimeList")
        expect(phoneToastText(refused + "bad score", de)).toBe("MyAnimeList hat eine ausstehende Änderung abgelehnt: bad score")
        expect(phoneToastText(refused + "bad score", en)).toBe("MyAnimeList rejected a pending change: bad score")
    })
    it("passes other messages through", () => {
        expect(phoneToastText("Library scanned", de)).toBe("Library scanned")
    })
})
