import { PLURAL_CATEGORIES, pluralCategory, type PluralCategory } from "@/lib/i18n/plural"

/**
 * A language catalog (src/lib/i18n/<lang>.json, kept in step by scripts/i18n-extract.mjs): key = the English text of a
 * `t(en, de)` pair, value = its translation, "" = not translated yet (the English text shows).
 *
 * Placeholder rule: in a key, each `${…}` of the English template is {0}, {1}, … in order ("Episode ${n}" -> "Episode {0}");
 * the value uses the same {n}, in any order. tr() only sees the finished text ("Episode 5"), so a text that is no key
 * itself is matched against the template keys, anchored at both ends, the one with the most fixed text first; a key
 * without fixed text, or with two placeholders side by side, never matches (it could split a value at any point).
 * A literal key never goes to the templates, translated or not: the extractor puts every literal text of the code in
 * every catalog, so only texts built from a template (or data) reach them.
 *
 * Plural rule: a value may be an object with one text per plural form of the language (lib/i18n/plural.ts), e.g. Russian
 * `{ "one": "{0} серия", "few": "{0} серии", "many": "{0} серий" }`. The form follows the number in the key's first
 * placeholder that holds one, or in the placeholder named by `"count": "{1}"`.
 */
export type PluralValue = Partial<Record<PluralCategory, string>> & { count?: string }
export type CatalogValue = string | PluralValue
export type CatalogJSON = Record<string, CatalogValue>

type Template = { pattern: RegExp, order: number[], value: CatalogValue, fixed: number }

export type Catalog = {
    language: string
    exact: Map<string, CatalogValue>
    templates: Template[]
    cache: Map<string, string>
}

const PLACEHOLDER = /\{(\d+)\}/g
const CACHE_LIMIT = 2000

/** The {n} placeholders of a text, sorted and without repeats. */
export function placeholdersOf(text: string): string[] {
    return [...new Set(text.match(PLACEHOLDER) ?? [])].sort()
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** A value counts as translated when it is a non-empty text or a plural object with all its forms. */
export function isTranslated(value: CatalogValue | undefined, language: string): boolean {
    if (!value) return false
    if (typeof value === "string") return true
    return (PLURAL_CATEGORIES[language] ?? ["other"]).every(category => !!value[category])
}

/** The texts of a value: the text itself, or every form of a plural object. */
export function formsOf(value: CatalogValue): string[] {
    return typeof value === "string" ? [value] : Object.entries(value).filter(([name]) => name !== "count").map(([, text]) => text as string)
}

/**
 * The number a placeholder's text writes, in English or the app language's writing: "1,234", "1.234", "1 234" group
 * thousands (a separator before exactly three digits), "1,5" and "2.5" have decimals. Undefined for a text that is no number.
 */
export function numberOf(text: string): number | undefined {
    const compact = text.replace(/[\s  ]/g, "")
    if (!/^\d+([.,]\d+)*$/.test(compact)) return undefined
    const groups = compact.split(/[.,]/)
    const last = groups[groups.length - 1]
    if (groups.length > 1 && last.length !== 3) return Number(`${groups.slice(0, -1).join("")}.${last}`)
    return Number(groups.join(""))
}

/** The form of a plural value for the numbers in `values` (placeholder index -> text). */
function pick(value: CatalogValue, language: string, values: Map<string, string>): string {
    if (typeof value === "string") return value
    const named = value.count?.match(/^\{(\d+)\}$/)?.[1]
    const counts = (named ? [values.get(named)] : [...values.keys()].sort().map(index => values.get(index)))
        .map(text => text === undefined ? undefined : numberOf(text))
        .filter((count): count is number => count !== undefined)
    const forms = PLURAL_CATEGORIES[language] ?? ["other"]
    const category = counts.length ? pluralCategory(language, counts[0]) : forms[forms.length - 1]
    return value[category] ?? value.other ?? value[forms[forms.length - 1]] ?? ""
}

function template(key: string, value: CatalogValue): Template | undefined {
    const parts = key.split(/\{(\d+)\}/) // fixed, index, fixed, index, …, fixed
    const order: number[] = []
    let source = "^"
    let fixed = 0
    for (let i = 0; i < parts.length; i++) {
        if (i % 2 === 0) {
            if (i > 0 && i < parts.length - 1 && parts[i] === "") return undefined // {0}{1}: no border between the values
            source += escape(parts[i])
            fixed += parts[i].length
        } else {
            order.push(Number(parts[i]))
            source += "([\\s\\S]*?)"
        }
    }
    if (fixed === 0) return undefined
    return { pattern: new RegExp(source + "$"), order, value, fixed }
}

export function compileCatalog(json: CatalogJSON, language = ""): Catalog {
    const exact = new Map<string, CatalogValue>()
    const templates: Template[] = []
    for (const [key, value] of Object.entries(json)) {
        if (!/\{\d+\}/.test(key)) {
            // every literal text of the code is a key: one without a translation stays English instead of falling to a
            // template ("Stream from your PC or home server" is no "{0} from {1}")
            exact.set(key, isTranslated(value, language) ? value : key)
            continue
        }
        if (!isTranslated(value, language)) continue
        const compiled = template(key, value)
        if (compiled) templates.push(compiled)
    }
    templates.sort((a, b) => b.fixed - a.fixed)
    return { language, exact, templates, cache: new Map() }
}

/**
 * An Arabic sentence reads right to left; a Latin title in it ("Re:Zero (2016)") would lose its brackets and punctuation to
 * the other side. The isolate marks (U+2068, U+2069, invisible) keep each filled value in one piece. Bare numbers need none.
 */
const RIGHT_TO_LEFT = new Set(["ar"])
const isolate = (text: string) => text === "" || numberOf(text) !== undefined ? text : `\u2068${text}\u2069`

/** The translation of a finished English text, or the English text when the catalog has none. */
export function translateText(catalog: Catalog, en: string): string {
    const exact = catalog.exact.get(en)
    if (exact !== undefined) return pick(exact, catalog.language, new Map())
    const cached = catalog.cache.get(en)
    if (cached !== undefined) return cached
    let result = en
    for (const { pattern, order, value } of catalog.templates) {
        const match = pattern.exec(en)
        if (!match) continue
        const values = new Map(order.map((index, i) => [String(index), match[i + 1]]))
        result = pick(value, catalog.language, values).replace(PLACEHOLDER, (whole, index: string) => {
            const text = values.get(index)
            if (text === undefined) return whole
            return RIGHT_TO_LEFT.has(catalog.language) ? isolate(text) : text
        })
        break
    }
    if (catalog.cache.size >= CACHE_LIMIT) catalog.cache.clear()
    catalog.cache.set(en, result)
    return result
}
