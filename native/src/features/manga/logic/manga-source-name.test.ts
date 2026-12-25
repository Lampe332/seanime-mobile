import { describe, expect, it } from "vitest"
import { mangaSourceOptions } from "./manga-source-name"

const en = (en: string) => en
const de = (_en: string, de: string) => de
const source = (id: string, name: string, lang: string) => ({ id, name, lang })
const labels = (sources: ReturnType<typeof source>[], language: string, t = en) => mangaSourceOptions(sources, t, language).map(option => option.label)

describe("manga source names", () => {
    it("tells sources of the same name apart by their language", () => {
        const plus = "MANGA Plus by SHUEISHA"
        const options = mangaSourceOptions([source("p-en", plus, "en"), source("p-fr", plus, "fr"), source("p-de", plus, "de"), source("p-all", plus, "all")], de, "de")
        expect(options).toEqual([
            { label: `${plus} · Deutsch`, value: "p-de" },
            { label: `${plus} · English`, value: "p-en" },
            { label: `${plus} · Français`, value: "p-fr" },
            { label: `${plus} · Mehrere Sprachen`, value: "p-all" },
        ])
    })

    it("keeps Portuguese and Brazilian Portuguese apart", () => {
        const [first, second] = labels([source("a", "Plus", "pt"), source("b", "Plus", "pt-BR")], "en")
        expect(first).not.toBe(second)
    })

    it("adds the language of a single source only when it is not the app's", () => {
        expect(labels([source("a", "Comix", "en")], "en")).toEqual(["Comix"])
        expect(labels([source("a", "Comix", "en")], "de")).toEqual(["Comix · English"])
        expect(labels([source("a", "WeebDex", "multi"), source("b", "MangaDex", "all"), source("c", "Local", "")], "de")).toEqual(["Local", "MangaDex", "WeebDex"])
    })
})
