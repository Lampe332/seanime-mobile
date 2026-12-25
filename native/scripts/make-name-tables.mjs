// Writes the tables of tags (public AniList API) and language names (Unicode CLDR, through Intl) the app ships.
// Run in native/: node scripts/make-name-tables.mjs
import fs from "node:fs"

const answer = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: "{ GenreCollection MediaTagCollection { name isAdult } }" }),
}).then(response => response.json())
const { GenreCollection: genres, MediaTagCollection: tags } = answer.data

const list = (names, indent = "    ") => names.map(name => `${indent}${JSON.stringify(name)},`).join("\n")
const byName = (a, b) => a.localeCompare(b, "en")
const named = adult => tags.filter(tag => tag.isAdult === adult).map(tag => tag.name).sort(byName)

fs.writeFileSync("src/features/search/logic/anilist-names.ts", `// written by scripts/make-name-tables.mjs from the public AniList API

/** AniList's genres without the adult one */
export const GENRES = [
${list(genres.filter(name => name !== "Hentai"))}
]

const TAGS = [
${list(named(false))}
]

const ADULT_TAGS = [
${list(named(true))}
]

export type MediaTag = { name: string, isAdult: boolean }

/** Every tag AniList knows, by name */
export const MEDIA_TAGS: MediaTag[] = [
    ...TAGS.map(name => ({ name, isAdult: false })),
    ...ADULT_TAGS.map(name => ({ name, isAdult: true })),
].sort((a, b) => (a.name < b.name ? -1 : 1))
`)

// two-letter codes of ISO 639-1, then the regional ones manga and anime sources use
const codes = []
const letters = "abcdefghijklmnopqrstuvwxyz"
const english = new Intl.DisplayNames("en", { type: "language", fallback: "none" })
for (const a of letters) for (const b of letters) if (english.of(a + b) && new Intl.Locale(a + b).maximize().language === a + b) codes.push(a + b)
codes.push("tl", "tw", "zh-mo", "zh-sg", "zh-my", "pt-br", "pt-pt", "es-419", "es-la", "es-es", "es-mx", "es-ar", "es-cl", "zh-hans", "zh-hant", "zh-hk", "zh-tw", "zh-cn", "en-us", "en-gb", "fr-ca", "fr-fr", "de-de", "ja-jp", "ko-kr", "it-it")
// Intl answers these two with the name of a wider language
const fixed = { tl: ["Tagalog", "Tagalog"], tw: ["Twi", "Twi"] }
const rows = codes.map(code => {
    if (fixed[code]) return `    ${JSON.stringify(code)}: ${JSON.stringify(fixed[code].join(" = "))},`
    const tag = code === "es-la" ? "es-419" : code
    const show = locale => new Intl.DisplayNames(locale, { type: "language", languageDisplay: "standard" }).of(tag)
    const own = show(tag)
    return `    ${JSON.stringify(code)}: ${JSON.stringify(`${show("en")} = ${own.charAt(0).toLocaleUpperCase(tag)}${own.slice(1)}`)},`
})
fs.writeFileSync("src/lib/language/language-names.generated.ts", `// written by scripts/make-name-tables.mjs from the Unicode language data (CLDR)

/** "English name = own name" */
const NAMES: Record<string, string> = {
${rows.join("\n")}
}

export type LanguageName = { name: string, nativeName: string }

/** Language code in small letters to its English name and the name its speakers use */
export const LANGUAGE_NAMES: Record<string, LanguageName> = Object.fromEntries(
    Object.entries(NAMES).map(([code, names]) => {
        const [name, nativeName] = names.split(" = ")
        return [code, { name, nativeName }]
    }),
)
`)
console.log(genres.length, "genres,", tags.length, "tags,", codes.length, "languages")
