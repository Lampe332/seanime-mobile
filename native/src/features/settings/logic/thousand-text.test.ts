import { APP_LANGUAGES, CATALOG_LOADERS } from "@/lib/language/app-language"
import { compileCatalog, translateText } from "@/lib/i18n/catalog"
import { formatNumber } from "@/lib/i18n/format"
import { describe, expect, it, vi } from "vitest"
import { DOWNLOADS, STARS } from "./thousand-stars"
import { announcement, downloadsText, milestonePair, milestoneText, pictureText, thanksText } from "./thousand-text"

const app = vi.hoisted(() => ({ language: "en" }))
vi.mock("@/lib/language/app-language", async original => ({ ...await original<object>(), getAppLanguage: () => app.language }))

const texts = (t: (en: string, de: string) => string) =>
    [milestoneText(t), thanksText(t), pictureText(t), announcement(t, true), announcement(t, false)]

describe("the texts with the two numbers", () => {
    for (const { value: language } of APP_LANGUAGES) {
        it(`are translated and hold both numbers in ${language}`, () => {
            app.language = language
            const load = CATALOG_LOADERS[language]
            const catalog = load ? compileCatalog(load(), language) : null
            const t = (en: string, de: string) => language === "de" ? de : catalog ? translateText(catalog, en) : en
            const downloads = formatNumber(DOWNLOADS, language)
            for (const text of [...texts(t), downloadsText(t)]) {
                expect(text).toContain(downloads)
                expect(text).not.toMatch(/[{}]/)
                if (language !== "en") expect(text).not.toMatch(/downloads and|\bstars\b|made of/)
            }
            for (const text of texts(t)) expect(text).toContain(formatNumber(STARS, language))
            // the settings search shows and finds the row by the text of the page
            const [en, de] = milestonePair()
            expect(t(en, de)).toBe(milestoneText(t))
        })
    }

    it("leave the other text about downloads alone", () => {
        const catalog = compileCatalog(CATALOG_LOADERS.es!(), "es")
        const text = translateText(catalog, "1.2 GB used by downloads")
        expect(text).toContain("1.2 GB")
        expect(text).not.toContain("used by")
    })
})
