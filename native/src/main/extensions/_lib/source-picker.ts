import type { Extension_Extension } from "@/api/generated/types"
import type { Translate } from "@/lib/app-language"
import { extensionLanguageLabel, languageKey } from "./extensions-phone"

/*
 * The rules of the "Pick your sources" sheet: what the user can do with a marketplace (watch, read, torrents), which
 * content languages it has for that, and which sources to list. The order is the language first, then the marketplace's
 * own order. Nothing here rates a source.
 */

/** What a source is for, in the order the sheet offers it */
export type SourceKind = "onlinestream-provider" | "manga-provider" | "anime-torrent-provider"

export const SOURCE_KINDS: SourceKind[] = ["onlinestream-provider", "manga-provider", "anime-torrent-provider"]

/**
 * A marketplace entry; `markedBroken` is the marketplace's own "not working" mark where its reader hands one on.
 * `kind: "apk"`: an installed APK source, listed with the marketplace's sources and marked "APK".
 */
export type SourceEntry = Extension_Extension & { markedBroken?: boolean, kind?: "apk" }

export function sourceKindLabel(kind: SourceKind, t: Translate) {
    if (kind === "manga-provider") return t("Read manga", "Manga lesen")
    if (kind === "anime-torrent-provider") return t("Torrents", "Torrents")
    return t("Watch online", "Online schauen")
}

/** The line under a kind's name; reading needs none */
export function sourceKindNote(kind: SourceKind, t: Translate) {
    if (kind === "onlinestream-provider") return t("Starts right away, nothing is saved.", "Startet sofort, nichts wird gespeichert.")
    if (kind === "anime-torrent-provider") return t("Loads the file first. For advanced users.", "Lädt erst die Datei. Für Fortgeschrittene.")
    return ""
}

/**
 * The language of a source as the sheet groups it: "EN" and "en" are "en", "pt-BR" is "pt", "MULTI", "all" (the APK
 * repos' word for it) or no language is "multi"
 */
export function sourceLanguage(lang?: string | null) {
    const key = languageKey(lang)
    return !key || key === "all" ? "multi" : key
}

export function sourceLanguageLabel(language: string, t: Translate) {
    return language === "multi" ? t("Multiple languages", "Mehrere Sprachen") : extensionLanguageLabel(language, t)
}

/** The kinds a marketplace has sources for; the others are not offered */
export function availableKinds(extensions: SourceEntry[] | undefined): SourceKind[] {
    return SOURCE_KINDS.filter(kind => (extensions ?? []).some(extension => extension.type === kind))
}

/** Watching comes first, reading second. Torrents are never chosen for the user. */
export function defaultKind(kinds: SourceKind[]): SourceKind | null {
    return kinds.find(kind => kind !== "anime-torrent-provider") ?? null
}

export type LanguageChip = { language: string, count: number }

/**
 * One chip per language the marketplace has for this kind, with its count: the app's language first (also when the
 * marketplace has nothing in it, then with 0), "several languages" second, the others as the marketplace lists them.
 */
export function languageChips(extensions: SourceEntry[] | undefined, kind: SourceKind | null, appLanguage: string): LanguageChip[] {
    const own = defaultLanguage(appLanguage)
    const counts = new Map<string, number>([[own, 0]])
    for (const extension of extensions ?? []) {
        if (extension.type !== kind) continue
        const language = sourceLanguage(extension.lang)
        counts.set(language, (counts.get(language) ?? 0) + 1)
    }
    const chips = [...counts].map(([language, count]) => ({ language, count }))
    const rank = (chip: LanguageChip) => chip.language === own ? 0 : chip.language === "multi" ? 1 : 2
    // a stable sort: the other languages keep the marketplace's order
    return chips.sort((a, b) => rank(a) - rank(b))
}

/**
 * The chips shown before "Other language" is tapped: the app's language, "several languages" and the chosen one, so the
 * sources start higher up. A single language left over is shown instead of a button for it.
 */
export function shownLanguageChips(chips: LanguageChip[], appLanguage: string, chosen: string, expanded: boolean): { shown: LanguageChip[], more: boolean } {
    const own = defaultLanguage(appLanguage)
    const shown = chips.filter(chip => chip.language === own || chip.language === "multi" || chip.language === chosen)
    return expanded || chips.length - shown.length < 2 ? { shown: chips, more: false } : { shown, more: true }
}

/** The language chosen when the sheet opens: the app's */
export function defaultLanguage(appLanguage: string) {
    return languageKey(appLanguage) || "en"
}

export type SourcePick = {
    /** Sources in the chosen language only, as many as its chip counts */
    items: SourceEntry[]
    /** The marketplace has nothing in the chosen language: `multi` and `english` stand in for the list */
    empty: boolean
    /** Sources in several languages: a group of their own below `items`, or a stand-in when `empty` */
    multi: SourceEntry[]
    english: SourceEntry[]
}

/** What the marketplace marks as not working goes last, the rest keeps its order */
function brokenLast(list: SourceEntry[]) {
    return [...list.filter(extension => !extension.markedBroken), ...list.filter(extension => extension.markedBroken)]
}

/**
 * The sources of one kind for one language, in the marketplace's own order: no sorting by name, so no source gains from
 * its first letter.
 */
export function pickSources(extensions: SourceEntry[] | undefined, kind: SourceKind | null, language: string): SourcePick {
    const ofKind = (extensions ?? []).filter(extension => extension.type === kind)
    const inLanguage = (wanted: string) => ofKind.filter(extension => sourceLanguage(extension.lang) === wanted)
    const exact = inLanguage(language)
    const multi = language === "multi" ? [] : inLanguage("multi")
    // kept apart: "Deutsch 2" on the chip lists two sources, the several-language ones follow under their own title
    if (exact.length) return { items: brokenLast(exact), empty: false, multi: brokenLast(multi), english: [] }
    return { items: [], empty: true, multi: brokenLast(multi), english: language === "en" ? [] : brokenLast(inLanguage("en")) }
}

/** How many of a marketplace's streaming, manga and torrent sources are installed */
export function installedSourceCount(extensions: SourceEntry[] | undefined, installedIds: Set<string>) {
    return (extensions ?? []).filter(extension => (SOURCE_KINDS as string[]).includes(extension.type) && installedIds.has(extension.id)).length
}
