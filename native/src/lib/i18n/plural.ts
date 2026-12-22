/**
 * Plural forms of the catalog languages, for whole numbers and the few decimals the app shows ("1,5 часа"). Own rules instead of
 * Intl.PluralRules: Hermes on Android does not have it. The rules follow CLDR for integers; Spanish, French,
 * Italian and Portuguese also have a "many" form for round millions ("1 millón de"), which never comes up in the app and falls
 * back to "other". English and German stay inline (`n === 1 ? … : …`), so they are not here.
 */
export type PluralCategory = "zero" | "one" | "two" | "few" | "many" | "other"

/** The forms a plural catalog value needs in each language (scripts/i18n-extract.mjs checks the same list). */
export const PLURAL_CATEGORIES: Record<string, PluralCategory[]> = {
    "es": ["one", "other"],
    "ru": ["one", "few", "many"],
    "zh-Hans": ["other"],
    "pt-BR": ["one", "other"],
    "fr": ["one", "other"],
    "ja": ["other"],
    "ko": ["other"],
    "it": ["one", "other"],
    "pl": ["one", "few", "many", "other"],
    "tr": ["other"],
    "id": ["other"],
    "vi": ["other"],
    "th": ["other"],
    "ar": ["zero", "one", "two", "few", "many", "other"],
}

export function pluralCategory(language: string, count: number): PluralCategory {
    const n = Math.abs(Math.trunc(count))
    switch (language) {
        case "ru": {
            // a fraction ("1,5 серии") takes CLDR's "other", which is the genitive singular of "few"
            if (!Number.isInteger(count)) return "few"
            const last = n % 10
            const lastTwo = n % 100
            if (last === 1 && lastTwo !== 11) return "one"
            if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return "few"
            return "many"
        }
        case "pl": {
            // only a fraction ("1,5 odcinka") takes "other"
            if (!Number.isInteger(count)) return "other"
            const last = n % 10
            const lastTwo = n % 100
            if (n === 1) return "one"
            return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? "few" : "many"
        }
        case "ar": {
            if (!Number.isInteger(count)) return "other"
            const lastTwo = n % 100
            if (n === 0) return "zero"
            if (n === 1) return "one"
            if (n === 2) return "two"
            if (lastTwo >= 3 && lastTwo <= 10) return "few"
            return lastTwo >= 11 ? "many" : "other"
        }
        case "it":
            return count === 1 || count === -1 ? "one" : "other"
        case "fr":
        case "pt-BR":
            return n <= 1 ? "one" : "other"
        case "zh-Hans":
        case "ja":
        case "ko":
        case "tr":
        case "id":
        case "vi":
        case "th":
            return "other"
        default:
            return n === 1 ? "one" : "other"
    }
}
