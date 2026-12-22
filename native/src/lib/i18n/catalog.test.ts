import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { extract, PLURAL_CATEGORIES as SCRIPT_PLURALS, valueProblem } from "../../../scripts/i18n-extract.mjs"
import { compileCatalog, type CatalogJSON, formsOf, isTranslated, numberOf, placeholdersOf, translateText } from "./catalog"
import { PLURAL_CATEGORIES, pluralCategory } from "./plural"

describe("translateText", () => {
    const catalog = compileCatalog({
        "Cancel": "Cancelar",
        "Not done yet": "",
        "Episode {0}": "Episodio {0}",
        "{0} of {1} downloaded": "Descargados: {1} de {0}",
        "{0} free": "{0} libres",
        "{0} chapters free": "{0} capítulos libres",
        "{0}{1} left": "faltan {0}{1}",
        "{0}": "{0}!",
    })

    it("gives the translation of a plain text", () => {
        expect(translateText(catalog, "Cancel")).toBe("Cancelar")
    })

    it("falls back to English for a text without translation or without key", () => {
        expect(translateText(catalog, "Not done yet")).toBe("Not done yet")
        expect(translateText(catalog, "Added later on another branch")).toBe("Added later on another branch")
    })

    it("keeps a literal text out of a template that happens to fit it (Nakama in zh: no \"your PC or home server · Stream\")", () => {
        const zh = compileCatalog({ "{0} from {1}": "{1} · {0}", "Stream from your PC or home server": "" }, "zh-Hans")
        expect(translateText(zh, "Stream from your PC or home server")).toBe("Stream from your PC or home server")
        expect(translateText(zh, "Action anime from 2024")).toBe("2024 · Action anime")
    })

    it("fills a template's placeholders, also in another order", () => {
        expect(translateText(catalog, "Episode 12")).toBe("Episodio 12")
        expect(translateText(catalog, "3 of 10 downloaded")).toBe("Descargados: 10 de 3")
    })

    it("only matches whole texts and prefers the template with more fixed text", () => {
        expect(translateText(catalog, "Watch Episode 12")).toBe("Watch Episode 12")
        expect(translateText(catalog, "4 chapters free")).toBe("4 capítulos libres")
        expect(translateText(catalog, "2 GB free")).toBe("2 GB libres")
    })

    it("never matches a key without fixed text or with two placeholders side by side", () => {
        expect(translateText(catalog, "5m left")).toBe("5m left")
        expect(translateText(catalog, "Anything")).toBe("Anything")
    })

    it("gives the same answer again from its cache", () => {
        expect(translateText(catalog, "Episode 7")).toBe("Episodio 7")
        expect(catalog.cache.get("Episode 7")).toBe("Episodio 7")
        expect(translateText(catalog, "Episode 7")).toBe("Episodio 7")
    })
})

describe("plural values", () => {
    const ru = compileCatalog({
        "{0} files": { one: "{0} файл", few: "{0} файла", many: "{0} файлов" },
        "{0} of {1} episodes watched": { count: "{1}", one: "{0} из {1} серии", few: "{0} из {1} серий", many: "{0} из {1} серий" },
        "Tap {0}.": "Нажми {0}.",
    }, "ru")

    it("picks the Russian form for 1 / 2-4 / 5+ and the teens", () => {
        expect(["1", "2", "4", "5", "11", "12", "21", "22", "25", "111", "1 234"].map(n => translateText(ru, `${n} files`))).toEqual([
            "1 файл", "2 файла", "4 файла", "5 файлов", "11 файлов", "12 файлов", "21 файл", "22 файла", "25 файлов", "111 файлов", "1 234 файла",
        ])
    })

    it("reads decimals and thousands in the number, not one long whole number", () => {
        expect(["1,5", "2.5", "21,5"].map(n => translateText(ru, `${n} files`))).toEqual(["1,5 файла", "2.5 файла", "21,5 файла"])
        expect(["1,000", "1.001", "1 002", "1 005"].map(n => translateText(ru, `${n} files`))).toEqual([
            "1,000 файлов", "1.001 файл", "1 002 файла", "1 005 файлов",
        ])
        expect([numberOf("1,5"), numberOf("1.234.567,5"), numberOf("12"), numberOf("abc"), numberOf("1,5,")]).toEqual([1.5, 1234567.5, 12, undefined, undefined])
        const fr = compileCatalog({ "{0} hours": { one: "{0} heure", other: "{0} heures" } }, "fr")
        expect(["0", "1,5", "2"].map(n => translateText(fr, `${n} hours`))).toEqual(["0 heure", "1,5 heure", "2 heures"])
    })

    it("follows the placeholder named by count", () => {
        expect(translateText(ru, "3 of 21 episodes watched")).toBe("3 из 21 серии")
        expect(translateText(ru, "3 of 12 episodes watched")).toBe("3 из 12 серий")
    })

    it("keeps an exact rich text with its {0} for fillParts", () => {
        expect(translateText(ru, "Tap {0}.")).toBe("Нажми {0}.")
    })

    it("treats 0 and 1 as one in French and Brazilian Portuguese", () => {
        const fr = compileCatalog({ "{0} files": { one: "{0} fichier", other: "{0} fichiers" } }, "fr")
        expect(["0", "1", "2"].map(n => translateText(fr, `${n} files`))).toEqual(["0 fichier", "1 fichier", "2 fichiers"])
        expect(pluralCategory("pt-BR", 0)).toBe("one")
        expect(pluralCategory("es", 0)).toBe("other")
    })

    it("has no plural in Japanese, Korean and Chinese", () => {
        expect([0, 1, 5].map(n => pluralCategory("ja", n))).toEqual(["other", "other", "other"])
        expect(pluralCategory("zh-Hans", 1)).toBe("other")
        expect(pluralCategory("ko", 1)).toBe("other")
    })

    it.each([
        ["it", { one: [1], other: [0, 2, 11, 21, 1.5] }],
        ["pl", { one: [1], few: [2, 4, 22, 104], many: [0, 5, 11, 12, 14, 21, 25, 112], other: [1.5, 2.5] }],
        ["tr", { other: [0, 1, 2, 1.5] }],
        ["id", { other: [0, 1, 2, 1.5] }],
        ["vi", { other: [0, 1, 2, 1.5] }],
        ["th", { other: [0, 1, 2, 1.5] }],
        ["ar", { zero: [0], one: [1], two: [2], few: [3, 10, 103], many: [11, 26, 99, 111], other: [100, 102, 200, 1.5] }],
    ] as [string, Record<string, number[]>][])("follows CLDR in %s", (language, forms) => {
        const cldr = new Intl.PluralRules(language)
        for (const [form, numbers] of Object.entries(forms)) for (const n of numbers) {
            expect(pluralCategory(language, n), `${language} ${n}`).toBe(form)
            // CLDR splits off 1 in Turkish, but the noun after a number stays the same: the catalog has one form
            if (language !== "tr") expect(cldr.select(n), `CLDR ${language} ${n}`).toBe(form)
        }
        const catalog = compileCatalog({ "{0} files": Object.fromEntries(PLURAL_CATEGORIES[language].map(form => [form, `{0} ${form}`])) }, language)
        for (const [form, numbers] of Object.entries(forms)) for (const n of numbers) expect(translateText(catalog, `${n} files`)).toBe(`${n} ${form}`)
    })

    it("keeps a Latin title in an Arabic sentence in one piece, numbers bare", () => {
        const ar = compileCatalog({ "{0} · {1}": "{0} · {1}", "Episode {0} of {1}": "الحلقة {0} من {1}" }, "ar")
        expect(translateText(ar, "Episode 5 of Re:Zero (2016)")).toBe("الحلقة 5 من \u2068Re:Zero (2016)\u2069")
        expect(translateText(ar, "K-On! · 1,234")).toBe("\u2068K-On!\u2069 · 1,234")
    })

    it("uses the same plural forms as scripts/i18n-extract.mjs", () => {
        expect(PLURAL_CATEGORIES).toEqual(SCRIPT_PLURALS)
    })

    it("are checked by the script: forms of the language, placeholders in every form", () => {
        expect(valueProblem("{0} files", { one: "{0} файл", few: "{0} файла", many: "{0} файлов" }, "ru")).toBeUndefined()
        expect(valueProblem("{0} files", { one: "{0} файл", few: "файла", many: "{0} файлов" }, "ru")).toContain("few")
        expect(valueProblem("{0} files", { one: "{0} fichier", few: "{0} x" }, "fr")).toContain("do not exist")
        expect(valueProblem("{0} files", { count: "{1}", one: "{0} fichier", other: "{0} fichiers" }, "fr")).toContain("count")
    })
})

describe("language catalogs", () => {
    const dir = __dirname
    const files = fs.readdirSync(dir).filter(name => name.endsWith(".json"))

    it("exist for every catalog language", () => {
        expect(files.sort()).toEqual(["ar.json", "es.json", "fr.json", "id.json", "it.json", "ja.json", "ko.json", "pl.json", "pt-BR.json", "ru.json", "th.json", "tr.json", "vi.json", "zh-Hans.json"])
    })

    // Every text of a t(en, de) call in the source (the extractor skips *.test.* files) must be translated in every catalog.
    // A text that is no display text (a design token name) is entered unchanged, as the glossary says, so it needs no exception.
    const sourceKeys = [...extract().keys.keys()] as string[]

    for (const file of files) {
        const json = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as CatalogJSON
        const language = file.replace(/\.json$/, "")

        // A catalog without a single translation is a new language whose texts are still to come: its keys must be there.
        // From the first translation on it must be complete like the others.
        const started = Object.values(json).some(Boolean)
        it(`${file}: every text of the source is in the catalog and ${started ? "translated" : "waits for its translation"}`, () => {
            const missing = sourceKeys.filter(key => started ? !isTranslated(json[key], language) : !(key in json))
            expect(missing, `${missing.length} texts of the source have no ${language} translation; run node scripts/i18n-extract.mjs, then fill them`).toEqual([])
        })

        it(`${file}: every translation has the placeholders of its English key, in every plural form`, () => {
            const bad = Object.entries(json).filter(([key, value]) => valueProblem(key, value, language) ||
                formsOf(value).some(form => form && placeholdersOf(key).join() !== placeholdersOf(form).join()))
            expect(bad).toEqual([])
        })

        it(`${file}: no literal text goes to a template, translated or not`, () => {
            const catalog = compileCatalog(json, language)
            const literal = Object.entries(json).filter(([key]) => !/\{\d+\}/.test(key))
            const wrong = literal.filter(([key, value]) => {
                const own = typeof value === "string" ? value || key : translateText(compileCatalog({ [key]: value }, language), key)
                return translateText(catalog, key) !== own
            }).map(([key]) => key)
            expect(wrong).toEqual([])
            // the same with every literal untranslated: what a catalog behind the code would show
            const empty = compileCatalog({ ...json, ...Object.fromEntries(literal.map(([key]) => [key, ""])) }, language)
            expect(literal.filter(([key]) => translateText(empty, key) !== key).map(([key]) => key)).toEqual([])
        })

        it(`${file}: every translated template is found by its own key`, () => {
            const catalog = compileCatalog(json, language)
            const wrong = Object.entries(json)
                .filter((entry): entry is [string, string] => typeof entry[1] === "string")
                .filter(([key, value]) => value && /\{\d+\}/.test(key) && !/\}\{/.test(key) && key.replace(/\{\d+\}/g, "") !== "")
                .filter(([key, value]) => {
                    const sample = (text: string) => text.replace(/\{(\d+)\}/g, (_, index: string) => `«${index}»`)
                    const plain = (text: string) => text.replace(/[\u2068\u2069]/g, "") // Arabic isolates the values
                    return plain(translateText(catalog, sample(key))) !== sample(value)
                })
                .map(([key]) => key)
            expect(wrong).toEqual([])
        })
    }
})
