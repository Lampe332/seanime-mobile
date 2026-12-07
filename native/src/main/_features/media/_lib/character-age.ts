/*
 * character-age.ts (Vollprüfung V16): AniList's character age is free text ("15", "15-", "17-18", "13 (Part 1), 16 (Part 2)",
 * "Unknown"). The characters section said "15- years old"; a trailing dash (AniList: that age or more) reads "15+", a range
 * gets an en dash, and text that is no age stays as it is without "years old".
 */

export type CharacterAge = { text: string, years: boolean }

export function formatCharacterAge(age: string | null | undefined): CharacterAge | null {
    const raw = age?.trim()
    if (!raw) return null
    const open = /^(\d{1,4})\s*[-–+~]$/.exec(raw)
    if (open) return { text: `${open[1]}+`, years: true }
    const range = /^(\d{1,4})\s*[-–~]\s*(\d{1,4})$/.exec(raw)
    if (range) return { text: `${range[1]}–${range[2]}`, years: true }
    if (/^\d{1,4}\+?$/.test(raw)) return { text: raw, years: true }
    // several ages or words: tidy the dashes, no "years old" after text
    return { text: raw.replace(/(\d)\s*-\s*(?=\d)/g, "$1–").replace(/(\d)-(?!\d)/g, "$1+"), years: false }
}
