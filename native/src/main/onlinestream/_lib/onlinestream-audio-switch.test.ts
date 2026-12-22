import { describe, expect, it } from "vitest"
import { audioSwitchDecision, audioSwitchMessage, providerSwitchMessage, sourceAudio } from "./onlinestream-audio-switch"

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

describe("sourceAudio (CA3): what the source really delivers", () => {
    it("asks a source without dub for sub, whatever was chosen elsewhere", () => {
        expect(sourceAudio({ supportsDub: false }, true)).toEqual({ dubbed: false, canSwitch: false })
    })
    it("follows the wish where the source has both", () => {
        expect(sourceAudio({ supportsDub: true }, true)).toEqual({ dubbed: true, canSwitch: true })
        expect(sourceAudio({ supportsDub: true }, false)).toEqual({ dubbed: false, canSwitch: true })
    })
    it("keeps the wish while the extensions still load", () => {
        expect(sourceAudio(undefined, true)).toEqual({ dubbed: true, canSwitch: true })
    })
})

describe("providerSwitchMessage", () => {
    const de = (_en: string, text: string) => text
    it("names the episode the other source lacks", () => {
        expect(providerSwitchMessage("episode-missing", 7, de)).toContain("Folge 7")
    })
    it("says when the other source did not answer", () => {
        expect(providerSwitchMessage("list-failed", 7, de)).not.toContain("Folge 7 gibt es")
    })
})
