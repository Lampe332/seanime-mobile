import type { Extension_Extension } from "@/api/generated/types"
import { describe, expect, it } from "vitest"
import { filterMarketplace, isAdultExtension, languageKey, languageRank } from "./extensions-phone"

const source = (id: string, lang: string, name = id) => ({
    id, name, type: "onlinestream-provider", version: "1.0.0", manifestURI: "https://example.com/" + id + ".json", language: "javascript", lang,
    author: "a", description: "", payload: "",
}) as Extension_Extension
const all = { type: "all", language: "all", search: "" } as const
const ids = (list: Extension_Extension[]) => list.map(extension => extension.id)

describe("language comparison", () => {
    it("reduces regional and script variants to one key", () => {
        expect(languageKey("pt-BR")).toBe("pt")
        expect(languageKey("pt")).toBe("pt")
        expect(languageKey("pt_BR")).toBe("pt")
        expect(languageKey("zh-Hans")).toBe("zh")
        expect(languageKey("ZH")).toBe("zh")
        expect(languageKey("KO")).toBe("ko")
        expect(languageKey("kr")).toBe("ko")
        expect(languageKey("multi")).toBe("multi")
        expect(languageKey(undefined)).toBe("")
    })

    it("ranks the app language first, then any language, then the rest", () => {
        expect(languageRank("pt", "pt-BR")).toBe(0)
        expect(languageRank("pt-br", "pt-BR")).toBe(0)
        expect(languageRank("zh", "zh-Hans")).toBe(0)
        expect(languageRank("zh-hans", "zh-Hans")).toBe(0)
        expect(languageRank("multi", "zh-Hans")).toBe(1)
        expect(languageRank("kr", "ko")).toBe(0)
        expect(languageRank("ko-KR", "ko")).toBe(0)
        expect(languageRank("", "pt-BR")).toBe(1)
        expect(languageRank("en", "pt-BR")).toBe(2)
    })

    it("puts the sources in the app language on top for pt-BR and zh-Hans", () => {
        const list = [source("a-en", "en"), source("b-multi", "multi"), source("c-pt", "pt"), source("d-zh", "zh"), source("e-ptbr", "pt-BR")]
        expect(ids(filterMarketplace(list, all, "pt-BR"))).toEqual(["c-pt", "e-ptbr", "b-multi", "a-en", "d-zh"])
        expect(ids(filterMarketplace(list, all, "zh-Hans"))).toEqual(["d-zh", "b-multi", "a-en", "c-pt", "e-ptbr"])
    })

    it("filters a language with its variants", () => {
        const list = [source("a-en", "en"), source("c-pt", "pt"), source("e-ptbr", "pt-BR")]
        expect(ids(filterMarketplace(list, { ...all, language: "pt" }, "en"))).toEqual(["c-pt", "e-ptbr"])
    })
})

describe("official marketplace order", () => {
    const list = [source("a", "en", "Alpha (18+)"), source("b", "de", "Beta"), source("c", "en", "Gamma")]

    it("knows 18+ entries by their name", () => {
        expect(isAdultExtension(list[0])).toBe(true)
        expect(isAdultExtension(list[1])).toBe(false)
    })

    it("sorts 18+ entries to the end and hides none", () => {
        expect(ids(filterMarketplace(list, all, "en", true))).toEqual(["c", "b", "a"])
        expect(ids(filterMarketplace(list, all, "en"))).toEqual(["a", "c", "b"])
    })
})
