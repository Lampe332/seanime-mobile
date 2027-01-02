import type { Translate } from "@/lib/language/app-language"
import { describe, expect, it } from "vitest"
import { languageList, pickTrack } from "./player-logic"
import { rememberedCodes } from "./player-menu-logic"
import { languageRows } from "./player-window-layout"
import { readableTrack, trackChoices, trackDisplayName, trackLanguageName } from "./track-names"

const en: Translate = english => english
const de: Translate = (_, german) => german
const track = (lang: string, title: string, id = 1) => ({ id, lang, title })
const name = (lang: string, title: string, t = de) => trackDisplayName(track(lang, title), t)

describe("track language names", () => {
    it("names 639-1, both 639-2 codes and regional tags", () => {
        expect(trackLanguageName("jpn", en)).toBe("Japanese")
        expect(trackLanguageName("chi", en)).toBe("Chinese")
        expect(trackLanguageName("zho", de)).toBe("Chinesisch")
        expect(trackLanguageName("zh-CN", en)).toBe("Chinese")
        expect(trackLanguageName("ger", de)).toBe("Deutsch")
        expect(trackLanguageName("pt_BR", en)).toBe("Portuguese")
    })

    it("names a language given by its name (online subtitles)", () => {
        expect(trackLanguageName("English", de)).toBe("Englisch")
        expect(trackLanguageName("Portuguese (Brazil)", de)).toBe("Portugiesisch")
    })

    it("unknown, undetermined and empty codes", () => {
        expect(trackLanguageName("ta", en)).toBe("Tamil")
        expect(trackLanguageName("xyz", en)).toBe("XYZ")
        expect(trackLanguageName("und", en)).toBe("")
        expect(trackLanguageName("", en)).toBe("")
    })
})

describe("track display names", () => {
    it("says the language once, in the app's language", () => {
        expect(name("ger", "German")).toBe("Deutsch")
        expect(name("eng", "English")).toBe("Englisch")
        expect(name("jpn", "日本語")).toBe("Japanisch")
        expect(name("ger", "Deutsch", en)).toBe("German")
        expect(name("chi", "chi")).toBe("Chinesisch")
    })

    it("keeps the region or script, from the title", () => {
        expect(name("fre", "French (France)")).toBe("Französisch (Frankreich)")
        expect(name("por", "Portuguese (Brazil)")).toBe("Portugiesisch (Brasilien)")
        expect(name("por", "Brazilian Portuguese")).toBe("Portugiesisch (Brasilien)")
        expect(name("spa", "Spanish (Latin America)")).toBe("Spanisch (Lateinamerika)")
        expect(name("spa", "Español (Latinoamérica)")).toBe("Spanisch (Lateinamerika)")
        expect(name("spa", "Spanish (Spain)")).toBe("Spanisch (Spanien)")
        expect(name("chi", "Chinese - (China)")).toBe("Chinesisch (China)")
        expect(name("zho", "Chinese (Simplified)")).toBe("Chinesisch (Vereinfacht)")
        expect(name("chi", "简体中文")).toBe("Chinesisch (Vereinfacht)")
        expect(name("eng", "English (US)")).toBe("Englisch (USA)")
    })

    it("keeps the region or script, from the tag", () => {
        expect(name("pt-BR", "")).toBe("Portugiesisch (Brasilien)")
        expect(name("es-419", "")).toBe("Spanisch (Lateinamerika)")
        expect(name("zh-Hant-TW", "")).toBe("Chinesisch (Traditionell)")
        expect(name("zh-CN", "CHS")).toBe("Chinesisch (Vereinfacht)")
        expect(name("por", "pt-BR")).toBe("Portugiesisch (Brasilien)")
        expect(name("en-NZ", "")).toBe("Englisch (NZ)")
        expect(name("Portuguese (Brazil)", "")).toBe("Portugiesisch (Brasilien)")
    })

    it("leaves out the region a language needs no word for", () => {
        expect(name("ja-JP", "")).toBe("Japanisch")
        expect(name("de-DE", "German")).toBe("Deutsch")
        expect(name("ko-KR", "Korean")).toBe("Koreanisch")
    })

    it("keeps everything else the title says", () => {
        expect(name("eng", "Signs & Songs")).toBe("Englisch · Signs & Songs")
        expect(name("eng", "English (SDH)")).toBe("Englisch · SDH")
        expect(name("ger", "Deutsch [Forced]")).toBe("Deutsch · Forced")
        expect(name("ger", "German Signs")).toBe("Deutsch · Signs")
        expect(name("eng", "Full Subs (en)")).toBe("Englisch · Full Subs")
        expect(name("eng", "ENG - Commie")).toBe("Englisch · Commie")
        expect(name("por", "Portuguese (Brazil) [Erai-raws]")).toBe("Portugiesisch (Brasilien) · Erai-raws")
        expect(name("eng", "[CC]")).toBe("Englisch · CC")
        expect(name("eng", "English (SDH) [Group]")).toBe("Englisch · (SDH) [Group]")
        expect(name("jpn", "Commentary")).toBe("Japanisch · Commentary")
    })

    it("another language in the title stays, as does a name inside a sentence or a word", () => {
        expect(name("eng", "German Signs")).toBe("Englisch · German Signs")
        expect(name("jpn", "For Japanese audio")).toBe("Japanisch · For Japanese audio")
        expect(name("eng", "Songs in English")).toBe("Englisch · Songs in English")
        expect(name("eng", "Englishman")).toBe("Englisch · Englishman")
    })

    it("no language code: the title names it, or the title alone", () => {
        expect(name("", "German")).toBe("Deutsch")
        expect(name("und", "Japanese [CC]")).toBe("Japanisch · CC")
        expect(name("", "Brazilian Portuguese")).toBe("Portugiesisch (Brasilien)")
        expect(name("", "Signs")).toBe("Signs")
        expect(name("und", "For Japanese audio")).toBe("For Japanese audio")
    })

    it("neither: the track number", () => {
        expect(trackDisplayName(track("", "", 3), en)).toBe("Track 3")
        expect(trackDisplayName(track("und", " ", 2), de)).toBe("Spur 2")
    })
})

describe("track choices", () => {
    const names = (tracks: ReturnType<typeof track>[], t = de) => trackChoices(tracks, t).map(choice => choice.name)

    it("sorts by language in the app's language, one language in the stream's order, tracks without one last", () => {
        const tracks = [track("", "Signs", 1), track("spa", "", 2), track("eng", "Signs & Songs", 3), track("ger", "", 4), track("eng", "", 5)]
        expect(names(tracks)).toEqual(["Deutsch", "Englisch · Signs & Songs", "Englisch", "Spanisch", "Signs"])
        expect(names(tracks, en)).toEqual(["English · Signs & Songs", "English", "German", "Spanish", "Signs"])
    })

    it("tells tracks of the same name apart by their number", () => {
        expect(names([track("eng", "", 1), track("eng", "English", 2), track("ger", "", 3)])).toEqual(["Deutsch", "Englisch · Spur 1", "Englisch · Spur 2"])
    })

    it("hands back the stream's own tracks and leaves the list as it was", () => {
        const tracks = [track("eng", "", 1), track("ger", "", 2)]
        expect(trackChoices(tracks, de)[0]?.track).toBe(tracks[1])
        expect(tracks.map(t => t.id)).toEqual([1, 2])
    })
})

describe("a name with an invisible character in it", () => {
    const hidden = { id: 3, type: "sub", lang: "E\u2060nglish", title: "E\u2060nglish (auto-generated)" }
    const german = { id: 4, type: "sub", lang: "German", title: "German", isDefault: true }

    it("reads as its language in the menu", () => {
        expect(trackDisplayName(readableTrack(hidden), en)).toBe("English · auto-generated")
        expect(languageRows([hidden, german].map(readableTrack), "sub", "en,eng,english").wishes[0]?.track?.id).toBe(3)
    })

    it("does not start by itself, only once it was picked", () => {
        expect(pickTrack([hidden, german], "sub", null, ["en", "eng", "english"])).toBe(4)
        expect(pickTrack([hidden, german], "sub", null, ["en", "eng", "english", ...languageList(rememberedCodes(hidden))])).toBe(3)
    })
})
