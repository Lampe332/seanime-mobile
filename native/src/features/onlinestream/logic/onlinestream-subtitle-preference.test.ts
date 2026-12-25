import { describe, expect, it } from "vitest"
import { findPreferredSubtitleTrack, isDefaultSubtitleTrack } from "./onlinestream-subtitle-preference"

const tracks = [
    { number: 1, language: "en", label: "English" },
    { number: 2, language: "de", label: "Signs" },
    { number: 3, language: "de", label: "Full" },
]
const found = (preference: Parameters<typeof findPreferredSubtitleTrack>[1]) => findPreferredSubtitleTrack(tracks, preference)?.number ?? null

describe("the remembered subtitle", () => {
    it("prefers language and label, then the language, then the label", () => {
        expect(found({ language: "DE ", label: "full" })).toBe(3)
        expect(found({ language: "de", label: "x" })).toBe(2)
        expect(found({ language: "fr", label: "signs" })).toBe(2)
    })
    it("finds nothing without a wish or with subtitles off", () => {
        expect(found({})).toBeNull()
        expect(found(undefined)).toBeNull()
        expect(found({ off: true, language: "de" })).toBeNull()
    })
})

it("takes the marked track as default, else the first", () => {
    const none = [{ isDefault: false }, { isDefault: false }]
    expect([0, 1, 2].map(i => isDefaultSubtitleTrack(none, i))).toEqual([true, false, false])
    expect([0, 1].map(i => isDefaultSubtitleTrack([{ isDefault: false }, { isDefault: true }], i))).toEqual([false, true])
})
