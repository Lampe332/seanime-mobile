// geschrieben nach: Auftrag Listen-Import (Regeln für vorhandene Einträge), mal/ids.ts (MAL-Nummern auf AniList), anilist/changes.ts (Warteschlange); kein Server-Quelltext

import type { ListKind } from "../anilist/store"
import { knownTitles, lookUpTitles, needsLookup } from "../mal/ids"
import type { CoreEnvironment } from "../registry"
import { type ImportItem, ListImportError } from "./read"

/*
 * The titles of an import file on AniList's numbers, through the MAL numbers (mal/ids.ts: `mal_ids`, asked of AniList in
 * blocks of 50 where not known yet). Shikimori's numbers are MAL's nearly always, but not always: a title found whose
 * name does not roughly match the file's is marked `uncertain`.
 */

type Json = Record<string, unknown>

export type ImportMatch = { item: ImportItem, anilistId: number | null, media: Json | null, uncertain: boolean }

export const ANILIST_UNREACHABLE = "AniList could not be asked for the titles. Try the import again later."

/** A title for comparing: lower case, no accents, letters and digits only */
export function normalizedTitle(text: string): string {
    return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
}

function titlesOf(media: Json | null): string[] {
    const title = (media?.title ?? {}) as Json
    const names = [title.userPreferred, title.romaji, title.english, title.native, ...(Array.isArray(media?.synonyms) ? media.synonyms : [])]
    return names.filter((name): name is string => typeof name === "string" && name.trim() !== "")
}

function similar(a: string, b: string): boolean {
    if (!a || !b) return false
    if (a === b) return true
    const short = a.length < b.length ? a : b
    const long = a.length < b.length ? b : a
    const squeezed = (text: string) => text.replace(/ /g, "")
    if (squeezed(short).length >= 4 && squeezed(long).includes(squeezed(short))) return true
    const words = (text: string) => new Set(text.split(" ").filter(Boolean))
    const left = words(a)
    const right = words(b)
    const shared = [...left].filter(part => right.has(part)).length
    return shared / new Set([...left, ...right]).size >= 0.5
}

/** Whether the file's title roughly matches one of AniList's (romaji, english, native, synonyms); no title: it does */
export function titleMatches(fileTitle: string, media: Json | null): boolean {
    const wanted = normalizedTitle(fileTitle)
    if (!wanted) return true
    return titlesOf(media).some(name => similar(wanted, normalizedTitle(name)))
}

/** The import's titles on AniList's numbers; throws ListImportError when AniList cannot be asked */
export async function matchImport(environment: CoreEnvironment, kind: ListKind, items: readonly ImportItem[]): Promise<ImportMatch[]> {
    const numbers = [...new Set(items.map(item => item.malId))]
    let known = await knownTitles(environment, kind, numbers)
    const now = environment.now()
    const asked = new Set<number>()
    const missing = items.filter(item => needsLookup(known.get(item.malId), now) && !asked.has(item.malId) && asked.add(item.malId))
    if (missing.length > 0) {
        const titles = missing.map(item => ({ malId: item.malId, title: item.title || null, total: item.total, totalVolumes: item.totalVolumes }))
        const { failed } = await lookUpTitles(environment, kind, titles, undefined, true)
        if (failed) throw new ListImportError(ANILIST_UNREACHABLE)
        known = await knownTitles(environment, kind, numbers)
    }
    return items.map(item => {
        const title = known.get(item.malId)
        const anilistId = title?.anilistId ?? null
        const media = anilistId === null ? null : title?.media ?? null
        return { item, anilistId, media, uncertain: anilistId !== null && !titleMatches(item.title, media) }
    })
}
