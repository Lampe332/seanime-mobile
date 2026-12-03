// geschrieben nach: MAL-Exportformat (myanimelist/myinfo/anime|manga, Feldnamen wie im Auftrag belegt) und Shikimoris
// app/views/users/list_exports/export.xml.builder (manga_mangadb_id, my_times_watched auch bei Manga, shiki_status)

import type { ListKind } from "../anilist/store"
import { type FuzzyDate, fuzzyFromMal } from "../mal/mapping"

/*
 * Reading a list exported by MyAnimeList, Shikimori or Kitsu (MAL's XML form, maybe gzipped). The file is flat: a root
 * <myanimelist>, a <myinfo> with <user_export_type> (1 anime, 2 manga) and one <anime> or <manga> per title, each with
 * plain child elements. A small reader of its own does that; values may be CDATA or carry XML entities.
 */

/** One title of the file, in the core's words (status as AniList's, score still MAL's 0 to 10) */
export type ImportItem = {
    malId: number
    title: string
    total: number | null
    totalVolumes: number | null
    progress: number
    progressVolumes: number
    /** MAL's 0 to 10, 0: no score */
    score: number
    status: string | null
    /** Shikimori's "Rewatching" (or "Rereading") */
    rewatching: boolean
    repeat: number
    startedAt: FuzzyDate | null
    completedAt: FuzzyDate | null
}

export type ImportFile = { kind: ListKind, items: ImportItem[], skipped: number }

/** The file cannot be read as a list export; the message is for the user */
export class ListImportError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "ListImportError"
    }
}

export const NOT_AN_EXPORT = "This file is not a MyAnimeList XML export."
export const BROKEN_EXPORT = "This file is damaged: an entry is not closed."
export const WRONG_KIND = (found: ListKind) => `This file holds ${found === "MANGA" ? "manga" : "anime"} entries; import it as ${found === "MANGA" ? "manga" : "anime"}.`

export const GZIP_BROKEN = "This .gz file could not be unpacked."
export const GZIP_UNSUPPORTED = "This file is gzipped; unpack it first."

/** gunzip in the shape of fflate's gunzipSync; the core uses no package itself, the app hands it in (as account/package.ts) */
export type Gunzip = (data: Uint8Array) => Uint8Array

/** The file's text; gzipped bytes (1f 8b) are unpacked first with the `gunzip` handed in */
export function exportText(data: Uint8Array | string, gunzip?: Gunzip): string {
    if (typeof data === "string") return data
    if (data.length >= 2 && data[0] === 0x1f && data[1] === 0x8b) {
        if (!gunzip) throw new ListImportError(GZIP_UNSUPPORTED)
        let unpacked: Uint8Array
        try {
            unpacked = gunzip(data)
        }
        catch {
            throw new ListImportError(GZIP_BROKEN)
        }
        return new TextDecoder().decode(unpacked)
    }
    return new TextDecoder().decode(data)
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" }

function decodeEntities(text: string): string {
    return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
        if (name[0] === "#") {
            const code = name[1] === "x" || name[1] === "X" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1))
            return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
        }
        return ENTITIES[name.toLowerCase()] ?? whole
    })
}

/** An element's text: CDATA sections as they are, everything else with its entities decoded */
function valueOf(raw: string): string {
    let text = ""
    let rest = raw
    for (;;) {
        const start = rest.indexOf("<![CDATA[")
        if (start < 0) break
        const end = rest.indexOf("]]>", start + 9)
        if (end < 0) throw new ListImportError(BROKEN_EXPORT)
        text += decodeEntities(rest.slice(0, start)) + rest.slice(start + 9, end)
        rest = rest.slice(end + 3)
    }
    return (text + decodeEntities(rest)).trim()
}

/** The child elements of a flat element, by name (the first of each name) */
function fieldsOf(body: string): Map<string, string> {
    const fields = new Map<string, string>()
    const pattern = /<([A-Za-z_][\w.-]*)\s*(?:\/>|>((?:<!\[CDATA\[[\s\S]*?\]\]>|[^<])*)<\/\1\s*>)/g
    for (const match of body.matchAll(pattern)) {
        if (!fields.has(match[1].toLowerCase())) fields.set(match[1].toLowerCase(), valueOf(match[2] ?? ""))
    }
    return fields
}

const count = (text: string | undefined): number => {
    const n = Number(text)
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

const countOrNull = (text: string | undefined): number | null => count(text) || null

function dateOf(text: string | undefined): FuzzyDate | null {
    const date = fuzzyFromMal(text)
    return typeof date.year === "number" ? date : null
}

const STATUS_WORDS: Record<string, string> = {
    watching: "CURRENT", reading: "CURRENT", current: "CURRENT", 1: "CURRENT",
    completed: "COMPLETED", 2: "COMPLETED",
    onhold: "PAUSED", paused: "PAUSED", 3: "PAUSED",
    dropped: "DROPPED", 4: "DROPPED",
    plantowatch: "PLANNING", plantoread: "PLANNING", planned: "PLANNING", planning: "PLANNING", 6: "PLANNING",
    rewatching: "CURRENT", rereading: "CURRENT",
}

const word = (text: string | undefined) => (text ?? "").toLowerCase().replace(/[\s_-]+/g, "")

/** MAL's status text or number as AniList's status, tolerant of case, spaces and hyphens; null when unknown */
export function statusFromExport(text: string | undefined): string | null {
    return STATUS_WORDS[word(text)] ?? null
}

function itemOf(fields: Map<string, string>, kind: ListKind): ImportItem | null {
    const malId = count(kind === "ANIME" ? fields.get("series_animedb_id") : fields.get("series_mangadb_id") ?? fields.get("manga_mangadb_id"))
    if (!malId) return null
    // Shikimori writes series_*, MAL's own manga export manga_*
    const field = (series: string, manga: string) => fields.get(series) ?? (kind === "MANGA" ? fields.get(manga) : undefined)
    const shiki = word(fields.get("shiki_status"))
    const rewatching = shiki === "rewatching" || shiki === "rereading"
        || (fields.get(kind === "ANIME" ? "my_rewatching" : "my_rereading") ?? "").trim() === "1"
    return {
        malId,
        title: field("series_title", "manga_title") ?? "",
        total: countOrNull(kind === "ANIME" ? fields.get("series_episodes") : field("series_chapters", "manga_chapters")),
        totalVolumes: kind === "MANGA" ? countOrNull(field("series_volumes", "manga_volumes")) : null,
        progress: count(kind === "ANIME" ? fields.get("my_watched_episodes") : fields.get("my_read_chapters")),
        progressVolumes: kind === "MANGA" ? count(fields.get("my_read_volumes")) : 0,
        score: Math.min(10, count(fields.get("my_score"))),
        status: statusFromExport(fields.get("my_status")) ?? statusFromExport(fields.get("shiki_status")),
        rewatching,
        repeat: count(kind === "ANIME" ? fields.get("my_times_watched") : fields.get("my_times_read") ?? fields.get("my_times_watched")),
        startedAt: dateOf(fields.get("my_start_date")),
        completedAt: dateOf(fields.get("my_finish_date")),
    }
}

/**
 * Reads a MAL XML export for the list `expected`. Throws ListImportError when the file is not an export, is damaged,
 * or holds the other kind of list. Entries without a MAL number are counted as `skipped`.
 */
export function readMalExport(data: Uint8Array | string, expected: ListKind, gunzip?: Gunzip): ImportFile {
    const text = exportText(data, gunzip).replace(/^﻿/, "").replace(/<!--[\s\S]*?-->/g, "")
    const root = /<myanimelist\b[^>]*>([\s\S]*?)<\/myanimelist\s*>/i.exec(text)
    if (!root) {
        if (/<myanimelist\b/i.test(text)) throw new ListImportError(BROKEN_EXPORT)
        throw new ListImportError(NOT_AN_EXPORT)
    }
    const body = root[1]
    const opened = (body.match(/<(anime|manga)\s*>/gi) ?? []).length
    const closed = (body.match(/<\/(anime|manga)\s*>/gi) ?? []).length
    if (opened !== closed) throw new ListImportError(BROKEN_EXPORT)

    const info = /<myinfo\b[^>]*>([\s\S]*?)<\/myinfo\s*>/i.exec(body)
    const exportType = info ? fieldsOf(info[1]).get("user_export_type") : undefined
    const entries = [...body.matchAll(/<(anime|manga)\s*>([\s\S]*?)<\/\1\s*>/gi)]
    const found: ListKind | null = exportType === "1" ? "ANIME" : exportType === "2" ? "MANGA"
        : entries[0] ? (entries[0][1].toLowerCase() === "manga" ? "MANGA" : "ANIME") : null
    if (found && found !== expected) throw new ListImportError(WRONG_KIND(found))
    if (entries.some(entry => (entry[1].toLowerCase() === "manga" ? "MANGA" : "ANIME") !== expected)) {
        throw new ListImportError(WRONG_KIND(expected === "ANIME" ? "MANGA" : "ANIME"))
    }

    const items: ImportItem[] = []
    let skipped = 0
    for (const entry of entries) {
        const item = itemOf(fieldsOf(entry[2]), expected)
        if (item) items.push(item)
        else skipped++
    }
    return { kind: expected, items, skipped }
}
