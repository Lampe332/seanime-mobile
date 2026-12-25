import { createStore } from "jotai"
import { afterEach, describe, expect, it } from "vitest"
import { APP_LANGUAGES, type AppLanguage, appLanguageAtom, asAppLanguage, CATALOG_LOADERS, getAppLanguage, languageForLocale, plural, tr, translate } from "./app-language"
import es from "@/lib/i18n/es.json"
import { storage } from "@/lib/storage"

const KEY = "seanime-mobile-language"

afterEach(() => storage.remove(KEY))

describe("languageForLocale", () => {
    it("takes the device language when the app has it", () => {
        expect(languageForLocale("es-MX")).toBe("es")
        expect(languageForLocale("es_ES")).toBe("es")
        expect(languageForLocale("de-AT")).toBe("de")
        expect(languageForLocale("ru-RU")).toBe("ru")
        expect(languageForLocale("fr-CA")).toBe("fr")
        expect(languageForLocale("ja-JP")).toBe("ja")
        expect(languageForLocale("ko-KR")).toBe("ko")
        expect(languageForLocale("pt-BR")).toBe("pt-BR")
        expect(languageForLocale("pt-PT")).toBe("pt-BR")
    })

    it("takes simplified Chinese only for the simplified script", () => {
        expect(languageForLocale("zh-Hans-CN")).toBe("zh-Hans")
        expect(languageForLocale("zh-CN")).toBe("zh-Hans")
        expect(languageForLocale("zh-SG")).toBe("zh-Hans")
        expect(languageForLocale("zh-Hant-TW")).toBe("en")
        expect(languageForLocale("zh-TW")).toBe("en")
    })

    it.each([
        ["it", "it-IT", "it-CH"], ["pl", "pl-PL", "pl"], ["tr", "tr-TR", "tr-CY"], ["id", "id-ID", "in-ID"],
        ["vi", "vi-VN", "vi"], ["th", "th-TH", "th-TH-u-ca-buddhist"], ["ar", "ar-EG", "ar-SA-u-nu-arab"],
    ])("takes the device language %s (%s, %s)", (language, ...locales) => {
        expect(locales.map(languageForLocale)).toEqual([language, language])
    })

    it("falls back to English", () => {
        expect(languageForLocale("nl-NL")).toBe("en")
        expect(languageForLocale("")).toBe("en")
        expect(languageForLocale(undefined)).toBe("en")
    })
})

describe("translate", () => {
    it("keeps English and German inline", () => {
        for (const language of ["en", "de"] as const) {
            expect(translate(language, "Cancel", "Abbrechen")).toBe(language === "en" ? "Cancel" : "Abbrechen")
        }
    })

    it("reads the catalog for the other languages and falls back to English", () => {
        expect(translate("es", "Cancel", "Abbrechen")).toBe(es["Cancel" as keyof typeof es] || "Cancel")
        expect(translate("es", "A text no catalog has yet", "Ein Text, den noch kein Katalog hat")).toBe("A text no catalog has yet")
    })

    it("has a loader for every catalog language that reads its own catalog", () => {
        const catalogLanguages = APP_LANGUAGES.map(language => language.value).filter(language => language !== "en" && language !== "de")
        expect(Object.keys(CATALOG_LOADERS).sort()).toEqual([...catalogLanguages].sort())
        expect(CATALOG_LOADERS.es?.()).toEqual(es)
        for (const language of catalogLanguages) {
            expect(Object.keys(CATALOG_LOADERS[language]?.() ?? {}).length, language).toBeGreaterThan(100)
        }
    })

    it("keeps a genre apart from the same word as a button action, and never shows the context", () => {
        expect(translate("zh-Hans", "[genre] Action", "Action")).toBe("动作")
        expect(translate("zh-Hans", "Action", "Aktion")).toBe("操作")
        expect(translate("ja", "[genre] Action", "Action")).toBe("アクション")
        expect(translate("ko", "[genre] Action", "Action")).toBe("액션")
        expect(translate("en", "[genre] Action", "Action")).toBe("Action")
        expect(translate("es", "[genre] Not in any catalog", "x")).toBe("Not in any catalog")
    })

    it("names every language in itself", () => {
        expect(APP_LANGUAGES.map(language => language.label)).toEqual(
            ["English", "Deutsch", "Español", "Русский", "简体中文", "Português (Brasil)", "Français", "日本語", "한국어",
                "Italiano", "Polski", "Türkçe", "Bahasa Indonesia", "Tiếng Việt", "ไทย", "العربية"])
        expect(asAppLanguage("zh-Hans")).toBe("zh-Hans")
        expect(asAppLanguage("klingon")).toBeUndefined()
    })
})

describe("stored language", () => {
    it("keeps the chosen language and tr() follows it", () => {
        const store = createStore()
        store.set(appLanguageAtom, "es")
        expect(storage.getString(KEY)).toBe(JSON.stringify("es"))
        expect(getAppLanguage()).toBe("es")
        expect(tr("Cancel", "Abbrechen")).toBe(es["Cancel" as keyof typeof es] || "Cancel")
        store.set(appLanguageAtom, "de")
        expect(getAppLanguage()).toBe("de")
        expect(tr("Cancel", "Abbrechen")).toBe("Abbrechen")
    })

    it("loads the catalog of a language picked while the app runs", () => {
        const store = createStore()
        store.set(appLanguageAtom, "es")
        expect(tr("Cancel", "Abbrechen")).toBe("Cancelar")
        store.set(appLanguageAtom, "fr")
        expect(tr("Cancel", "Abbrechen")).toBe("Annuler")
    })

    it("ignores a stored value that is no app language", () => {
        storage.set(KEY, JSON.stringify("xx"))
        expect(asAppLanguage(getAppLanguage())).toBeDefined()
        expect(getAppLanguage()).not.toBe("xx")
    })
})

describe("plural", () => {
    // C2 of the device test: a playlist with one episode showed "1 episodes"
    const episodes = (language: AppLanguage, n: number) => plural((en, de) => translate(language, en, de), n, ["1 episode", "{0} episodes"], ["1 Episode", "{0} Episoden"])

    it("counts episodes in the form of each language", () => {
        expect([1, 2].map(n => episodes("en", n))).toEqual(["1 episode", "2 episodes"])
        expect([1, 2].map(n => episodes("de", n))).toEqual(["1 Episode", "2 Episoden"])
        expect([1, 3, 5, 21].map(n => episodes("ru", n))).toEqual(["1 серия", "3 серии", "5 серий", "21 серия"])
        expect([1, 2].map(n => episodes("fr", n))).toEqual(["1 épisode", "2 épisodes"])
    })
})
