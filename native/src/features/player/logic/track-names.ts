import type { Translate } from "@/lib/language/app-language"
import { LANGUAGE_NAMES } from "@/lib/language/language-names.generated"
import type { PlayerTrack } from "./player-logic"

/*
 * Names of audio and subtitle tracks in the player menu. mpv gives each track a language code (`lang`: "chi", "zh-CN",
 * "jpn" …) and the file's own title (`title`, mostly English). Rule: "Language (Region) · Rest" with language and region
 * in the app's language ("French (France)" → "Französisch (Frankreich)", "English (SDH)" → "Englisch · SDH"); the title
 * only loses the words that name its own language, everything else stays, so two tracks of a language can be told apart.
 * Own tables instead of Intl.DisplayNames: Hermes does not ship it.
 */

type Language = { codes: string[], en: string, de: string, native?: string }

// The languages anime releases carry, with ISO 639-1 and both ISO 639-2 codes (B and T).
const LANGUAGES: Language[] = [
    { codes: ["ja", "jpn", "jp"], en: "Japanese", de: "Japanisch", native: "日本語" },
    { codes: ["en", "eng"], en: "English", de: "Englisch" },
    { codes: ["de", "ger", "deu"], en: "German", de: "Deutsch" },
    { codes: ["zh", "chi", "zho", "chs", "cht", "cmn", "yue"], en: "Chinese", de: "Chinesisch", native: "中文" },
    { codes: ["fr", "fre", "fra"], en: "French", de: "Französisch", native: "Français" },
    { codes: ["es", "spa"], en: "Spanish", de: "Spanisch", native: "Español" },
    { codes: ["it", "ita"], en: "Italian", de: "Italienisch", native: "Italiano" },
    { codes: ["pt", "por"], en: "Portuguese", de: "Portugiesisch", native: "Português" },
    { codes: ["ru", "rus"], en: "Russian", de: "Russisch", native: "Русский" },
    { codes: ["ko", "kor"], en: "Korean", de: "Koreanisch", native: "한국어" },
    { codes: ["ar", "ara"], en: "Arabic", de: "Arabisch", native: "العربية" },
    { codes: ["pl", "pol"], en: "Polish", de: "Polnisch", native: "Polski" },
    { codes: ["nl", "dut", "nld"], en: "Dutch", de: "Niederländisch", native: "Nederlands" },
    { codes: ["tr", "tur"], en: "Turkish", de: "Türkisch", native: "Türkçe" },
    { codes: ["sv", "swe"], en: "Swedish", de: "Schwedisch", native: "Svenska" },
    { codes: ["no", "nor", "nb", "nob"], en: "Norwegian", de: "Norwegisch", native: "Norsk" },
    { codes: ["da", "dan"], en: "Danish", de: "Dänisch", native: "Dansk" },
    { codes: ["fi", "fin"], en: "Finnish", de: "Finnisch", native: "Suomi" },
    { codes: ["cs", "cze", "ces"], en: "Czech", de: "Tschechisch", native: "Čeština" },
    { codes: ["hu", "hun"], en: "Hungarian", de: "Ungarisch", native: "Magyar" },
    { codes: ["ro", "rum", "ron"], en: "Romanian", de: "Rumänisch", native: "Română" },
    { codes: ["el", "gre", "ell"], en: "Greek", de: "Griechisch", native: "Ελληνικά" },
    { codes: ["he", "heb"], en: "Hebrew", de: "Hebräisch", native: "עברית" },
    { codes: ["hi", "hin"], en: "Hindi", de: "Hindi", native: "हिन्दी" },
    { codes: ["id", "ind"], en: "Indonesian", de: "Indonesisch", native: "Bahasa Indonesia" },
    { codes: ["ms", "may", "msa"], en: "Malay", de: "Malaiisch", native: "Bahasa Melayu" },
    { codes: ["th", "tha"], en: "Thai", de: "Thailändisch", native: "ไทย" },
    { codes: ["vi", "vie"], en: "Vietnamese", de: "Vietnamesisch", native: "Tiếng Việt" },
    { codes: ["uk", "ukr"], en: "Ukrainian", de: "Ukrainisch", native: "Українська" },
    { codes: ["fil", "tl", "tgl"], en: "Filipino", de: "Filipino" },
    { codes: ["ca", "cat"], en: "Catalan", de: "Katalanisch", native: "Català" },
    { codes: ["sl", "slv"], en: "Slovenian", de: "Slowenisch", native: "Slovenščina" },
    { codes: ["et", "est"], en: "Estonian", de: "Estnisch", native: "Eesti" },
    { codes: ["lv", "lav"], en: "Latvian", de: "Lettisch", native: "Latviešu" },
    { codes: ["lt", "lit"], en: "Lithuanian", de: "Litauisch", native: "Lietuvių" },
    { codes: ["bn", "ben"], en: "Bengali", de: "Bengalisch", native: "বাংলা" },
    { codes: ["sw", "swa"], en: "Swahili", de: "Suaheli", native: "Kiswahili" },
    { codes: ["bg", "bul"], en: "Bulgarian", de: "Bulgarisch", native: "Български" },
    { codes: ["hr", "hrv"], en: "Croatian", de: "Kroatisch", native: "Hrvatski" },
    { codes: ["sr", "srp"], en: "Serbian", de: "Serbisch", native: "Српски" },
    { codes: ["sk", "slo", "slk"], en: "Slovak", de: "Slowakisch", native: "Slovenčina" },
    { codes: ["fa", "per", "fas"], en: "Persian", de: "Persisch", native: "فارسی" },
]

const BY_CODE = new Map(LANGUAGES.flatMap(language => language.codes.map(code => [code, language] as const)))

/** `of`: the languages (first code) it belongs to; `tags`: its subtags; `words`: how titles write it, lower case */
type Region = { of: string[], tags: string[], words: string[], en: string, de: string }

const REGIONS: Region[] = [
    { of: ["pt"], tags: ["br"], words: ["brazilian", "brazil", "brasileiro", "brasil", "brasilien"], en: "Brazil", de: "Brasilien" },
    { of: ["pt"], tags: ["pt"], words: ["portugal", "european"], en: "Portugal", de: "Portugal" },
    {
        of: ["es"], tags: ["419", "la", "mx", "ar", "cl", "co", "pe"],
        words: ["latin america", "latin american", "latinoamérica", "latinoamericano", "américa latina", "lateinamerika", "latino", "latam", "latin"],
        en: "Latin America", de: "Lateinamerika",
    },
    { of: ["es"], tags: ["es"], words: ["spain", "españa", "spanien", "castilian", "castellano", "european"], en: "Spain", de: "Spanien" },
    { of: ["fr"], tags: ["fr"], words: ["france", "frankreich"], en: "France", de: "Frankreich" },
    { of: ["fr", "en"], tags: ["ca"], words: ["canadian", "canada", "kanada"], en: "Canada", de: "Kanada" },
    { of: ["zh"], tags: ["hans", "chs"], words: ["simplified", "vereinfacht", "简体", "简中"], en: "Simplified", de: "Vereinfacht" },
    { of: ["zh"], tags: ["hant", "cht"], words: ["traditional", "traditionell", "繁體", "繁体", "繁中"], en: "Traditional", de: "Traditionell" },
    { of: ["zh"], tags: ["cn"], words: ["china"], en: "China", de: "China" },
    { of: ["zh"], tags: ["tw"], words: ["taiwan"], en: "Taiwan", de: "Taiwan" },
    { of: ["zh"], tags: ["hk"], words: ["hong kong", "hongkong"], en: "Hong Kong", de: "Hongkong" },
    { of: ["en"], tags: ["us"], words: ["usa", "american"], en: "USA", de: "USA" },
    { of: ["en"], tags: ["gb", "uk"], words: ["united kingdom", "british"], en: "United Kingdom", de: "Vereinigtes Königreich" },
    { of: ["de"], tags: ["at"], words: ["austria", "österreich"], en: "Austria", de: "Österreich" },
    { of: ["de", "fr", "it"], tags: ["ch"], words: ["switzerland", "schweiz"], en: "Switzerland", de: "Schweiz" },
]

// a language's home country says nothing new ("ja-JP"); where the country is written like the language ("de-DE") it needs no entry
const HOME: Record<string, string> = { ja: "jp", ko: "kr", sv: "se", da: "dk", cs: "cz", el: "gr", he: "il", hi: "in", vi: "vn", uk: "ua", fa: "ir", ms: "my" }

// "und" (undetermined), "mul", "zxx": mpv's way of saying it does not know
const NO_LANGUAGE = new Set(["und", "mul", "zxx", "mis", "unknown"])

function tagParts(lang: string) {
    return lang.trim().toLowerCase().split(/[-_]/)
}

function languageNames(language: Language) {
    return [language.en, language.de, language.native ?? ""].filter(Boolean).map(name => name.toLowerCase())
}

function regionsOf(language: Language) {
    return REGIONS.filter(region => region.of.includes(language.codes[0]!))
}

// letters by their two cases instead of \p{L}: Hermes' support for Unicode property classes is not something to rely on
function isWordChar(char: string | undefined) {
    return !!char && (char.toLowerCase() !== char.toUpperCase() || (char >= "0" && char <= "9"))
}

/** The piece without `word` at its start, or at its end when that is not the end of a sentence ("Songs in English") */
function cutWord(piece: string, word: string) {
    const lower = piece.toLowerCase()
    const rest = piece.slice(word.length)
    if (lower.startsWith(word) && !isWordChar(rest[0])) return rest.trim()
    const front = piece.slice(0, piece.length - word.length)
    if (lower.endsWith(word) && !isWordChar(front[front.length - 1]) && !/\s/.test(front.trim())) return front.trim()
    return null
}

/** The same for a code: a short one is only taken for a code when it is the whole piece or in capitals ("ENG - Group") */
function cutCode(piece: string, code: string) {
    if (piece.toLowerCase() === code) return ""
    const upper = code.toUpperCase()
    if (piece.startsWith(upper) && !isWordChar(piece[upper.length])) return piece.slice(upper.length).trim()
    if (piece.endsWith(upper) && !isWordChar(piece[piece.length - upper.length - 1])) return piece.slice(0, -upper.length).trim()
    return null
}

function trimMarks(text: string) {
    return text.replace(/^[\s\-–—|/·,:;_]+|[\s\-–—|/·,:;_]+$/g, "")
}

/** A piece of the title without the words that name its language and region */
function cutLanguage(piece: string, language: Language) {
    let rest = piece.trim()
    let region: Region | undefined
    const regions = regionsOf(language)
    for (;;) {
        const current = rest
        let next = languageNames(language).map(name => cutWord(current, name)).find(cut => cut !== null)
        if (next === undefined) {
            for (const candidate of regions) {
                next = candidate.words.map(word => cutWord(current, word)).find(cut => cut !== null)
                    // "fr" alone is the language, not the country
                    ?? candidate.tags.filter(tag => tag !== language.codes[0]).map(tag => cutCode(current, tag)).find(cut => cut !== null)
                if (next === undefined) continue
                region ??= candidate
                break
            }
        }
        next ??= language.codes.map(code => cutCode(current, code)).find(cut => cut !== null)
        if (next === undefined || next === null) return { rest, region }
        rest = trimMarks(next)
    }
}

// "pt-BR" as a whole piece of the title
function cutTag(piece: string, language: Language) {
    const [code, sub, ...more] = tagParts(piece)
    if (!sub || more.length || !language.codes.includes(code!)) return null
    const region = regionsOf(language).find(candidate => candidate.tags.includes(sub))
    return region ? { rest: "", region } : null
}

// brackets and separators between the pieces of a title; a hyphen only with spaces around it ("Erai-raws")
const PIECES = /([()[\]{}|/·,:;]|\s[-–—]\s)/

function readTitle(title: string, language: Language) {
    let region: Region | undefined
    const text = title.split(PIECES).map((piece, index) => {
        if (index % 2 || !piece.trim()) return piece
        const cut = cutTag(piece, language) ?? cutLanguage(piece, language)
        region ??= cut.region
        // the spaces around a piece belong to the title, not to the word that was cut out
        return cut.rest === piece.trim() ? piece : ` ${cut.rest} `
    }).join("")
    const tidy = trimMarks(text.replace(/[([{]\s*[)\]}]/g, " ").replace(/([([{])\s+/g, "$1").replace(/\s+([)\]}])/g, "$1").replace(/\s+/g, " "))
    const single = /^[([{]([^()[\]{}]*)[)\]}]$/.exec(tidy)
    return { rest: single ? single[1]!.trim() : tidy, region }
}

/** The language a text starts with: "Japanese [CC]", "Brazilian Portuguese"; not "For Japanese audio" */
function languageInText(text: string) {
    const start = text.split(PIECES).find(piece => piece.trim())?.trim() ?? ""
    return LANGUAGES.find(language => languageNames(language).some(name => {
        const starts = start.toLowerCase().startsWith(name) && !isWordChar(start[name.length])
        return starts || (start.toLowerCase().endsWith(name) && !cutLanguage(start, language).rest)
    }))
}

function languageOf(lang: string): Language | undefined {
    const code = tagParts(lang)[0]!
    if (!code || NO_LANGUAGE.has(code)) return undefined
    const name = LANGUAGE_NAMES[code]?.name || lang.trim().toUpperCase()
    return BY_CODE.get(code) ?? languageInText(lang) ?? { codes: [code], en: name, de: name }
}

/** The language of a track: from its code, without one from the title when that begins with a language's name */
export function trackLanguage(track: Pick<PlayerTrack, "lang" | "title">) {
    return languageOf(track.lang) ?? (NO_LANGUAGE.has(tagParts(track.lang)[0]!) || !track.lang.trim() ? languageInText(track.title) : undefined)
}

/** The language of an app language or a stored code ("pt-BR", "fre") as a choice of the player settings: names and code list */
export function languageChoice(code: string) {
    const language = languageOf(code)
    if (!language) return null
    return { en: language.en, de: language.de, codes: [...new Set([code.trim().toLowerCase(), ...language.codes, language.en.toLowerCase()])].join(",") }
}

/** "jpn" → "Japanese"/"Japanisch", "zh-CN" → "Chinese"; unknown codes as upper case, none → "". */
export function trackLanguageName(lang: string | undefined, t: Translate) {
    const language = languageOf(lang ?? "")
    return language ? t(language.en, language.de) : ""
}

/** "zh-Hant-TW" → Traditional, "en-NZ" → "NZ", "ja-JP" → nothing */
function tagRegion(lang: string, language: Language, t: Translate) {
    const parts = tagParts(lang)
    if (!language.codes.includes(parts[0]!)) {
        const region = readTitle(lang, language).region
        return region ? t(region.en, region.de) : ""
    }
    const subtags = parts.length > 1 ? parts.slice(1) : parts.filter(part => part === "chs" || part === "cht")
    const regions = regionsOf(language)
    for (const sub of subtags) {
        const region = regions.find(candidate => candidate.tags.includes(sub))
        if (region) return t(region.en, region.de)
        if (sub.length === 2 && sub !== language.codes[0] && sub !== HOME[language.codes[0]!]) return sub.toUpperCase()
    }
    return ""
}

const INVISIBLE = /[\u200b-\u200f\u2060-\u2064\ufeff]/g

/**
 * The track as the menu reads it. A source may write an invisible character into "English" so that no player starts with
 * it by itself; the menu then listed it as an unknown language and English as missing. The start keeps to the source's own text.
 */
export function readableTrack<T extends Pick<PlayerTrack, "lang" | "title">>(track: T): T {
    return { ...track, lang: track.lang.replace(INVISIBLE, ""), title: track.title.replace(INVISIBLE, "") }
}

/** The name in the player menu: "Chinese (China)", "English · Signs & Songs", "Japanese", "Track 3". */
export function trackDisplayName(track: Pick<PlayerTrack, "id" | "lang" | "title">, t: Translate) {
    const language = trackLanguage(track)
    if (!language) return track.title.trim() || t(`Track ${track.id}`, `Spur ${track.id}`)
    const { rest, region } = readTitle(track.title, language)
    const place = region ? t(region.en, region.de) : tagRegion(track.lang, language, t)
    const name = t(language.en, language.de)
    return `${name}${place ? ` (${place})` : ""}${rest ? ` · ${rest}` : ""}`
}

/**
 * The tracks as the languages window lists them: by language in the app's language, those of one language in the stream's
 * order, those without a language last; equal names get the track's number.
 */
export function trackChoices<T extends Pick<PlayerTrack, "id" | "lang" | "title">>(tracks: T[], t: Translate) {
    const choices = tracks.map(track => {
        const language = trackLanguage(track)
        return { track, language: language ? t(language.en, language.de) : "", name: trackDisplayName(track, t) }
    })
    return choices
        .map(({ track, language, name }) => {
            const twin = choices.some(other => other.track !== track && other.name === name)
            return { track, language, name: twin && language ? `${name} · ${t(`Track ${track.id}`, `Spur ${track.id}`)}` : name }
        })
        .sort((a, b) => a.language && b.language ? a.language.localeCompare(b.language) : Number(!a.language) - Number(!b.language))
}
