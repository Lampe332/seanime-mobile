import type { Extension_Extension } from "@/api/generated/types"
import { describe, expect, it } from "vitest"
import { extensionMeta, filterMarketplace, getInstalledOverview, installedCount, hasPlainHost, isAdultExtension, isExtensionIconUrl, languageKey, languageRank } from "./extensions-phone"

const source = (id: string, lang: string, name = id) => ({
    id, name, type: "onlinestream-provider", version: "1.0.0", manifestURI: "https://example.com/" + id + ".json", language: "javascript", lang,
    author: "a", description: "", payload: "",
}) as Extension_Extension
const all = { type: "all", language: "all", search: "" } as const
const ids = (list: Extension_Extension[]) => list.map(extension => extension.id)

describe("line under the name", () => {
    const de = (_en: string, text: string) => text

    it("names the content language of every source, also several or none given", () => {
        expect(extensionMeta(source("a", "de"), de)).toBe("1.0.0 · a · Deutsch")
        expect(extensionMeta(source("a", "multi"), de)).toBe("1.0.0 · a · Mehrere Sprachen")
        expect(extensionMeta(source("a", ""), de)).toBe("1.0.0 · a · Mehrere Sprachen")
    })

    it("leaves a plugin without one language as it is", () => {
        expect(extensionMeta({ ...source("a", "multi"), type: "plugin" }, de)).toBe("1.0.0 · a")
        expect(extensionMeta({ ...source("a", "en"), type: "plugin" }, de)).toBe("1.0.0 · a · English")
    })
})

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

describe("hasPlainHost", () => {
    it("takes a host of letters, digits, dots and hyphens, a port, an IPv6 literal", () => {
        expect(hasPlainHost("https://raw.githubusercontent.com/a/b/main/x.json")).toBe(true)
        expect(hasPlainHost("http://10.0.2.2:8765/x")).toBe(true)
        expect(hasPlainHost("https://[::1]/x")).toBe(true)
    })

    it("refuses hidden or unusual characters in the host, user info and an empty host", () => {
        expect(hasPlainHost("https://​raw.githubusercontent.com/x")).toBe(false)
        expect(hasPlainHost("https://﻿raw.githubusercontent.com/x")).toBe(false)
        expect(hasPlainHost("https://bücher.example/x")).toBe(false)
        expect(hasPlainHost("https://user:pw@raw.githubusercontent.com/x")).toBe(false)
        expect(hasPlainHost("https:///x")).toBe(false)
    })

    it("keeps an extension icon only on a plain host", () => {
        expect(isExtensionIconUrl("https://raw.githubusercontent.com/a/b/main/icon.png")).toBe(true)
        expect(isExtensionIconUrl("https://​raw.githubusercontent.com/a/b/main/icon.png")).toBe(false)
    })
})

describe("installed overview with APK sources", () => {
    const one = { extensions: [source("stream", "en")] } as unknown as Parameters<typeof getInstalledOverview>[0]
    const keys = (overview: ReturnType<typeof getInstalledOverview>) => overview.groups.map(group => group.key)

    it("keeps the empty streaming and manga groups without APK sources", () => {
        const overview = getInstalledOverview(one, "")
        expect(overview.total).toBe(1)
        expect(keys(overview)).toEqual(["onlinestream-provider", "manga-provider"])
    })

    it("counts APK sources and drops the empty group they cover", () => {
        const overview = getInstalledOverview(one, "", ["manga-provider", "onlinestream-provider"])
        expect(overview.total).toBe(3)
        expect(keys(overview)).toEqual(["onlinestream-provider"])
    })

    it("keeps a group away that an APK source covered earlier on this visit, so removing it does not move the list (R1)", () => {
        const overview = getInstalledOverview(one, "", [], ["manga-provider"])
        expect(overview.total).toBe(1)
        expect(keys(overview)).toEqual(["onlinestream-provider"])
    })
})

describe("installedCount", () => {
    it("counts the stream addons too: no \"0 installed\" above an installed addon", () => {
        expect(installedCount({ total: 0 }, [{}])).toBe(1)
        expect(installedCount({ total: 3 }, [{}, {}])).toBe(5)
        expect(installedCount({ total: 2 }, undefined)).toBe(2)
    })
})
