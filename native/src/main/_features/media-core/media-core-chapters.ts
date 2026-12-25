type ChapterKind = "opening" | "ending" | "intro"

/** The first rule that fits names the chapter; `m` because a name can have several lines */
const KIND_RULES: [ChapterKind, RegExp][] = [
    ["opening", /opening$|^opening\s|^op$/im],
    ["ending", /ending$|^ending\s|^ed$|^credits/im],
    ["intro", /^intro$|recap/im],
]

function chapterKind(label: string | null): ChapterKind | undefined {
    return KIND_RULES.find(([, rule]) => rule.test(label ?? ""))?.[0]
}

/** The user's comma separated patterns; `regex` is missing where one is invalid */
function parsePatterns(value: string): { source: string, regex?: RegExp }[] {
    return value.split(",").map(part => part.trim()).filter(Boolean).map(source => {
        try {
            return { source, regex: new RegExp(source, "i") }
        }
        catch {
            return { source }
        }
    })
}

export function getSkipPatternError(value: string): string {
    const invalid = parsePatterns(value).find(pattern => !pattern.regex)
    return invalid ? `Invalid regex: ${invalid.source}` : ""
}

/**
 * The chapters skipped without asking: the first opening, the first ending and whatever the user's patterns match.
 * `guardIntro`: an "Intro" without an "Opening" leaves open which part is the song, so nothing is skipped by default.
 */
export function getSkipChapters<T extends { label: string | null }>(chapters: T[], patterns: string, { guardIntro = true }: { guardIntro?: boolean } = {}): T[] {
    const kinds = chapters.map(chapter => chapterKind(chapter.label))
    const opening = kinds.indexOf("opening")
    const unclear = guardIntro && opening < 0 && kinds.includes("intro")
    const standard = unclear ? [] : [opening, kinds.indexOf("ending")]
    const wanted = parsePatterns(patterns)
    return chapters.filter(({ label }, index) => standard.includes(index)
        || (label !== null && wanted.some(({ regex }) => regex?.test(label))))
}
