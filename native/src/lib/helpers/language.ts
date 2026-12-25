type Track = { label?: string; language?: string; title?: string }

/** What subtitle tracks call a language, after its code */
const NAMES = `
en eng english
ru rus russian
fr fre fra french français
de ger deu german deutsch
es spa spanish español castellano
it ita italian italiano
pt por portuguese português brazilian
nl dut nld dutch nederlands
pl pol polish polski
uk ukr ukrainian
ja jpn japanese
zh chi zho chinese
ko kor korean
ar ara arabic
hi hin hindi
tr tur turkish
vi vie vietnamese
sv swe swedish svenska
da dan danish dansk
fi fin finnish suomi
no nor norwegian norsk
el gre greek
he heb hebrew
id ind indonesian
th tha thai
`

const CODES = new Map(NAMES.trim().split("\n").flatMap(line => {
    const names = line.split(" ")
    return names.map(name => [name, names[0]] as const)
}))

/** The first match wins: kana before ideographs (Japanese has both), Ukrainian letters before Cyrillic */
const SCRIPTS: [RegExp, string][] = [
    [/[\uac00-\ud7a3]/, "ko"],
    [/[\u3040-\u30ff]/, "ja"],
    [/[\u3400-\u4dbf\u4e00-\u9fff]/, "zh"],
    [/[єіїґ]/i, "uk"],
    [/[\u0400-\u04ff]/, "ru"],
    [/[\u0e00-\u0e7f]/, "th"],
    [/[\u0600-\u06ff]/, "ar"],
    [/[\u0590-\u05ff]/, "he"],
    [/[\u0370-\u03ff]/, "el"],
    [/[\u0900-\u097f]/, "hi"],
    [/[\u0980-\u09ff]/, "bn"],
    // only letters French, Spanish and Portuguese do not have
    [/[\u1ea0-\u1ef9ơưđ]/i, "vi"],
]

const clean = (text: string | undefined) => text?.trim().toLowerCase() ?? ""
const wordsOf = (text: string | undefined) => clean(text).split(/[^a-z0-9\u00c0-\u00ff]+/).filter(Boolean)
const codeOf = (tag: string) => CODES.get(tag) ?? (tag.length === 2 ? tag : null)

function codeOfLabel(label: string): string | null {
    const script = SCRIPTS.find(([letters]) => letters.test(label))
    if (script) return script[1]
    const name = wordsOf(label).find(word => CODES.has(word))
    return name ? CODES.get(name)! : null
}

/** The language code of a track: its tag, else what its label says */
export function detectTrackLanguage(source: { label?: string; language?: string }): string | null {
    return codeOf(clean(source.language)) ?? codeOfLabel(source.label ?? "")
}

/** Whether a track is in the preferred language, given as a code or a name */
export function isTrackLanguageMatch(source: Track, preference: string): boolean {
    const wanted = clean(preference)
    if (!wanted) return false
    const code = codeOf(wanted) ?? wanted

    if (detectTrackLanguage({ language: source.language, label: source.label || source.title }) === code) return true
    return [clean(source.language), ...[source.language, source.label, source.title].flatMap(wordsOf)]
        .some(word => word === wanted || word === code || codeOf(word) === code)
}
