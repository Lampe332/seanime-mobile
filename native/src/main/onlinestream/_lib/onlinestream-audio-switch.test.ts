import { describe, expect, it } from "vitest"
import { audioSwitchDecision, audioSwitchMessage } from "./onlinestream-audio-switch"

const en = (english: string) => english
const de = (_: string, german: string) => german

describe("Sub/Dub switch", () => {
    it("switches when the other audio has the episode on screen", () => {
        expect(audioSwitchDecision(9, [1, 2, 9, 10])).toBe("switch")
        expect(audioSwitchDecision(null, [1, 2])).toBe("switch")
    })
    it("keeps the audio when the other list lacks the episode (Apothecary Diaries S3, episode 9 only subbed)", () => {
        expect(audioSwitchDecision(9, [1, 2, 3, 4, 5, 6, 7, 8])).toBe("episode-missing")
        expect(audioSwitchDecision(9, [])).toBe("episode-missing")
    })
    it("keeps the audio when the other list could not be loaded", () => {
        expect(audioSwitchDecision(9, null)).toBe("list-failed")
        expect(audioSwitchDecision(null, null)).toBe("list-failed")
    })
    it("says why in the app's language", () => {
        expect(audioSwitchMessage("episode-missing", 9, true, en)).toBe("Episode 9 isn't available dubbed")
        expect(audioSwitchMessage("episode-missing", 9, true, de)).toBe("Folge 9 gibt es nicht als Dub")
        expect(audioSwitchMessage("episode-missing", 3, false, de)).toBe("Folge 3 gibt es nicht als Sub")
        expect(audioSwitchMessage("list-failed", 9, true, en)).toBe("Dub list could not be loaded")
        expect(audioSwitchMessage("list-failed", 9, true, de)).toBe("Die Dub-Liste konnte nicht geladen werden")
    })
})
