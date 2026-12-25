import { describe, expect, it } from "vitest"
import {
    availableKinds, defaultKind, defaultLanguage, installedSourceCount, languageChips, pickSources, shownLanguageChips, sourceLanguage,
    type SourceEntry,
} from "./source-picker"

function source(id: string, lang: string | undefined, type = "onlinestream-provider", markedBroken = false) {
    return { id, name: id, type, lang, manifestURI: `https://example.org/${id}.json`, markedBroken } as SourceEntry
}

const ids = (list: SourceEntry[]) => list.map(item => item.id)

// a marketplace in its own order, with the spellings marketplaces use
const market = [
    source("zeta", "EN"),
    source("alpha", "en"),
    source("many", "MULTI"),
    source("brasil", "pt-BR"),
    source("lisboa", "pt"),
    source("hanzi", "zh"),
    source("jianti", "zh-Hans"),
    source("plain", undefined),
    source("reader", "en", "manga-provider"),
    source("seeds", "multi", "anime-torrent-provider"),
]

describe("content languages", () => {
    it("reads every spelling of a language as one", () => {
        expect(["EN", "en", " En "].map(sourceLanguage)).toEqual(["en", "en", "en"])
        expect(["pt", "pt-BR", "pt_br"].map(sourceLanguage)).toEqual(["pt", "pt", "pt"])
        expect(["zh", "zh-Hans", "ZH-hant"].map(sourceLanguage)).toEqual(["zh", "zh", "zh"])
        expect(["MULTI", "multi", "", undefined, null].map(sourceLanguage)).toEqual(["multi", "multi", "multi", "multi", "multi"])
    })

    it("offers only the languages the marketplace has, each with its count", () => {
        expect(languageChips(market, "onlinestream-provider", "en")).toEqual([
            { language: "en", count: 2 }, { language: "multi", count: 2 }, { language: "pt", count: 2 }, { language: "zh", count: 2 },
        ])
        expect(languageChips(market, "manga-provider", "en")).toEqual([{ language: "en", count: 1 }])
    })

    it("puts the app's language first and chooses it, also in a regional spelling", () => {
        expect(languageChips(market, "onlinestream-provider", "zh-Hans").map(chip => chip.language)).toEqual(["zh", "multi", "en", "pt"])
        expect(defaultLanguage("pt-BR")).toBe("pt")
        expect(defaultLanguage("zh-Hans")).toBe("zh")
        expect(defaultLanguage("")).toBe("en")
    })

    it("keeps the app's language as a chip with 0 when the marketplace has nothing in it", () => {
        expect(languageChips(market, "onlinestream-provider", "ja")[0]).toEqual({ language: "ja", count: 0 })
        expect(languageChips(market, "onlinestream-provider", "ja").map(chip => chip.language)).toEqual(["ja", "multi", "en", "pt", "zh"])
    })
})

describe("what to do", () => {
    it("hides the kinds a marketplace does not have", () => {
        expect(availableKinds(market)).toEqual(["onlinestream-provider", "manga-provider", "anime-torrent-provider"])
        expect(availableKinds([source("reader", "en", "manga-provider"), source("tool", "en", "plugin")])).toEqual(["manga-provider"])
        expect(availableKinds(undefined)).toEqual([])
    })

    it("chooses watching, else reading, and never torrents", () => {
        expect(defaultKind(availableKinds(market))).toBe("onlinestream-provider")
        expect(defaultKind(["manga-provider", "anime-torrent-provider"])).toBe("manga-provider")
        expect(defaultKind(["anime-torrent-provider"])).toBeNull()
    })
})

describe("the list", () => {
    it("lists the chosen language, its several-language sources apart, in the marketplace's order", () => {
        // "zeta" stays before "alpha": no sorting by name
        const en = pickSources(market, "onlinestream-provider", "en")
        expect(ids(en.items)).toEqual(["zeta", "alpha"])
        expect(ids(en.multi)).toEqual(["many", "plain"])
        // the list matches the chip: as many items as the language counts
        expect(en.items).toHaveLength(languageChips(market, "onlinestream-provider", "en").find(chip => chip.language === "en")!.count)
        expect(ids(pickSources(market, "onlinestream-provider", "pt").items)).toEqual(["brasil", "lisboa"])
        expect(pickSources(market, "onlinestream-provider", "multi")).toEqual(expect.objectContaining({ multi: [] }))
        expect(ids(pickSources(market, "onlinestream-provider", "multi").items)).toEqual(["many", "plain"])
        expect(ids(pickSources(market, "manga-provider", "en").items)).toEqual(["reader"])
    })

    it("moves what the marketplace marks as not working to the end", () => {
        const marked = [source("down", "en", "onlinestream-provider", true), source("up", "en"), source("any", "multi")]
        expect(ids(pickSources(marked, "onlinestream-provider", "en").items)).toEqual(["up", "down"])
        expect(ids(pickSources(marked, "onlinestream-provider", "en").multi)).toEqual(["any"])
    })

    it("offers sources in several languages and English ones when the language has none", () => {
        const pick = pickSources(market, "onlinestream-provider", "ja")
        expect(pick.empty).toBe(true)
        expect(pick.items).toEqual([])
        expect(ids(pick.multi)).toEqual(["many", "plain"])
        expect(ids(pick.english)).toEqual(["zeta", "alpha"])
    })

    it("has no English stand-ins for English itself", () => {
        const pick = pickSources([source("many", "multi")], "onlinestream-provider", "en")
        expect(pick).toEqual({ items: [], empty: true, multi: [expect.objectContaining({ id: "many" })], english: [] })
    })

    it("lists a marketplace without a language field under several languages", () => {
        const bare = [source("one", undefined), source("two", undefined)]
        expect(languageChips(bare, "onlinestream-provider", "de")).toEqual([{ language: "de", count: 0 }, { language: "multi", count: 2 }])
        const pick = pickSources(bare, "onlinestream-provider", "de")
        expect(pick.empty).toBe(true)
        expect(ids(pick.multi)).toEqual(["one", "two"])
        expect(ids(pickSources(bare, "onlinestream-provider", "multi").items)).toEqual(["one", "two"])
    })
})

describe("installed sources", () => {
    it("counts the marketplace's streaming, manga and torrent sources that are installed", () => {
        expect(installedSourceCount(market, new Set(["alpha", "reader", "elsewhere"]))).toBe(2)
        expect(installedSourceCount([source("tool", "en", "plugin")], new Set(["tool"]))).toBe(0)
    })
})

describe("installed APK sources", () => {
    const apk = (id: string, lang: string, type = "onlinestream-provider") => ({ ...source(id, lang, type), kind: "apk" as const }) as SourceEntry

    it("join the marketplace's sources in the kinds, chips and list", () => {
        const list = [...market, apk("apk:a", "de"), apk("apk:m", "de", "manga-provider")]
        expect(availableKinds([apk("apk:m", "de", "manga-provider")])).toEqual(["manga-provider"])
        expect(languageChips(list, "onlinestream-provider", "en")).toContainEqual({ language: "de", count: expect.any(Number) })
        expect(pickSources(list, "onlinestream-provider", "de").items.map(entry => entry.id)).toContain("apk:a")
        expect(pickSources(list, "manga-provider", "de").items.map(entry => entry.id)).toContain("apk:m")
        expect(installedSourceCount(list, new Set(["apk:a", "apk:m"]))).toBe(2)
    })

    it("count the language all as several languages", () => {
        expect(sourceLanguage("all")).toBe("multi")
        expect(languageChips([apk("apk:x", "all")], "onlinestream-provider", "en")).toEqual([{ language: "en", count: 0 }, { language: "multi", count: 1 }])
        const pick = pickSources([apk("apk:x", "all"), apk("apk:y", "de")], "onlinestream-provider", "de")
        expect(pick.items.map(entry => entry.id)).toEqual(["apk:y"])
        expect(pick.multi.map(entry => entry.id)).toEqual(["apk:x"])
    })
})

describe("shownLanguageChips (E7)", () => {
    const chips = ["en", "multi", "de", "es", "pt"].map(language => ({ language, count: 1 }))
    const shown = (...args: Parameters<typeof shownLanguageChips>) => {
        const result = shownLanguageChips(...args)
        return [result.shown.map(chip => chip.language), result.more]
    }
    it("starts with the app's language and several languages, the rest behind a button", () => {
        expect(shown(chips, "de", "de", false)).toEqual([["multi", "de"], true])
    })
    it("keeps the chosen language in sight and shows all once asked", () => {
        expect(shown(chips, "de", "pt", false)).toEqual([["multi", "de", "pt"], true])
        expect(shown(chips, "de", "de", true)).toEqual([["en", "multi", "de", "es", "pt"], false])
    })
    it("shows a single language left over instead of a button for it", () => {
        expect(shown(chips.slice(0, 3), "en", "en", false)).toEqual([["en", "multi", "de"], false])
    })
})
