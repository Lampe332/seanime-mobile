import type { Translate } from "@/lib/language/app-language"
import { extensionLanguageLabel, languageRank } from "@/features/extensions/logic/extensions-phone"
import { sourceLanguage } from "@/features/extensions/logic/source-picker"

type MangaSource = { id: string, name: string, lang?: string }

/**
 * The manga sources to choose from, by name. One extension can install a source per language, all with the same name:
 * those say their language, as the extension list does, and so does a source in another language than the app's.
 */
export function mangaSourceOptions(sources: MangaSource[] | undefined, t: Translate, appLanguage: string): { label: string, value: string }[] {
    const count = new Map<string, number>()
    for (const source of sources ?? []) count.set(source.name, (count.get(source.name) ?? 0) + 1)
    return (sources ?? []).map(source => {
        const multi = sourceLanguage(source.lang) === "multi"
        const named = (count.get(source.name) ?? 0) > 1 || (!multi && languageRank(source.lang, appLanguage) === 2)
        return { label: named ? `${source.name} · ${extensionLanguageLabel(multi ? "multi" : source.lang, t)}` : source.name, value: source.id }
    }).sort((a, b) => a.label.localeCompare(b.label))
}
