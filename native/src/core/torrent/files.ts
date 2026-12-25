// geschrieben nach: App-Typ BatchEpisodeFiles (src/api/generated), eigenem $habari (über library/local-files.ts) und docs/EIGENER-KERN.md §4q „Torrent-Reste“; kein Server-Quelltext

import { readName } from "../library/local-files"
import { amount, isVideo, nameOf, type TorrentDeviceFile } from "./device"

/* Own reading of a file's place in a collection (docs/EIGENER-KERN.md §4q "Torrent-Reste"): */

/** Kind words of the parser that mark something besides the episodes */
const EXTRA_KINDS = new Set(["op", "ed", "ncop", "nced", "nc", "sp", "special", "specials", "ova", "ovas", "oad", "oads", "oav", "oavs", "pv", "preview", "menu", "trailer", "extra", "extras", "bonus"])
/** A folder of extras ("Extras", "Specials", "NC", "OVA", "Menus", …) */
const EXTRA_FOLDER = /(?:^|[^a-z])(?:extras?|specials?|sps?|bonus|nc|ncop|nced|creditless|ovas?|oads?|oavs?|menus?|trailers?|pvs?|previews?|cms?)(?:$|[^a-z])/i
/** A folder that names its extras beside the episodes ("Show (Season 1 + Specials)", "Show (01-12 + OVA)") holds both */
const MIXED_FOLDER = /^(?=.*[+&]).*(?:(?:^|[^a-z0-9])s(?:easons?)? ?\d|\d ?[-~] ?\d)/i
/** A name with season and episode ("S01E10-Special Training"): what follows is the episode's title; "S01E05.5" and season 0 are none */
const NUMBERED_NAME = /^.*?(?:^|[^a-z0-9])s0*[1-9]\d?[ ._-]?e\d{1,4}(?!\d|\.\d(?!\d))/i
const EXTRA_AFTER_NUMBER = /(?:^|[^a-z0-9])(?:nc ?(?:op|ed)\d*|creditless|ova\d*|oad\d*|oav\d*|sp\d*)(?:$|[^a-z0-9])/i
/** "S00E03": a special with a number of its own, not episode 3 */
const SEASON_ZERO = /(?:^|[^a-z0-9])s0+[ ._-]?e\d{1,4}(?!\d)/i
/** An extra in a file's name: openings and endings with their number, specials, OVAs, menus, recaps */
const EXTRA_NAME = /(?:^|[^a-z0-9])(?:nc ?(?:op|ed)\d*|(?:op|ed)\d+|sp\d*|specials?|ova\d*|oad\d*|oav\d*|extras?|bonus|menu\d*|pv\d*|trailer|preview|recap|creditless)(?:$|[^a-z0-9])/i
/** A season in a folder's name ("Season 2", "S02", "Show S2 [1080p]") */
const SEASON_FOLDER = /(?:^|[^a-z0-9])(?:season ?|s)0*(\d{1,2})(?:$|[^a-z0-9])/i

/** "S01E01-The Journey's End" (EMBER's season packs): the parser reads no episode when a word follows without a space */
const SEASON_EPISODE = /(?:^|[^a-z0-9])s(\d{1,2})[ ._-]?e(\d{1,4})(?:v\d)?(?=$|[^0-9])/i
/** The episode alone in brackets ("Show [01][1080p]") */
const BRACKET_NUMBER = /\[(\d{1,4})(?:v\d)?\]/i

export const positive = (value: unknown) => {
    const number = Number(value)
    return Number.isInteger(number) && number > 0 ? number : 0
}

/**
 * The number a name ends its title with when the parser read none ("Show 01", "01"): the last word of 1–4 digits (with
 * a version, "01v2"), not a year; a number with a decimal ("01.5") is a recap, an extra
 */
function numberLeftInTitle(stem: string): { episode: number, extra: boolean } {
    const plain = stem.replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, " ")
    if (/(?:^|[\s_-])\d{1,4}\.\d(?:$|[\s_-])/.test(plain)) return { episode: 0, extra: true }
    const words = plain.split(/[\s._-]+/).filter(word => /^\d{1,4}(?:v\d)?$/i.test(word) && !/^(?:19|20)\d\d$/.test(word))
    return { episode: positive(Number.parseInt(words.at(-1) ?? "", 10)), extra: false }
}

/** What a file's path says: the episode its name numbers (0: none), its season (0: none) and whether it is an extra */
export function episodeOfName(path: string): { episode: number, season: number, extra: boolean } {
    const name = nameOf(path)
    const folders = path.slice(0, path.length - name.length).split(/[\\/]/).filter(Boolean).reverse()
    const read = readName(name)
    let episode = positive(read.parsed.episode)
    const numbered = NUMBERED_NAME.exec(name)?.[0]
    let extra = (numbered ? EXTRA_NAME.test(numbered) || EXTRA_AFTER_NUMBER.test(name.slice(numbered.length)) : read.kinds.some(kind => EXTRA_KINDS.has(kind)) || EXTRA_NAME.test(name))
        || folders.some(folder => EXTRA_FOLDER.test(folder) && !MIXED_FOLDER.test(folder))
    let season = positive(read.parsed.season)
    if (!episode && read.parsed.episode === undefined) {
        const stem = name.slice(0, name.lastIndexOf(".") > 0 ? name.lastIndexOf(".") : name.length)
        const both = SEASON_EPISODE.exec(stem)
        if (both) {
            episode = positive(both[2])
            season ||= positive(both[1])
        } else {
            const left = numberLeftInTitle(stem)
            episode = left.episode
            extra ||= left.extra
            const bracket = episode ? null : BRACKET_NUMBER.exec(stem)?.[1]
            if (bracket && !/^(?:19|20)\d\d$|^(?:480|540|576|720|1080|2160)$/.test(bracket)) episode = positive(Number.parseInt(bracket, 10))
        }
    }
    for (const folder of folders) {
        if (season) break
        season = positive(SEASON_FOLDER.exec(folder)?.[1])
    }
    return { episode, season, extra }
}

/** Whether a file's name numbers it episode 0 (a prologue): `episodeOfName` gives 0 for a name without a number too */
function isEpisodeZero(path: string): boolean {
    const isZero = (value: unknown) => /^0+(?:v\d)?$/i.test(String(value ?? ""))
    const name = nameOf(path)
    const read = readName(name).parsed.episode
    if (read !== undefined) return isZero(read)
    const stem = name.slice(0, name.lastIndexOf(".") > 0 ? name.lastIndexOf(".") : name.length)
    const both = SEASON_EPISODE.exec(stem)
    if (both) return isZero(both[2])
    const last = stem.replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, " ").split(/[\s._-]+/).filter(word => /^\d{1,4}(?:v\d)?$/i.test(word)).at(-1)
    return isZero(last ?? BRACKET_NUMBER.exec(stem)?.[1])
}

export type FileWanted = {
    /** The file the user chose */
    fileIndex?: unknown
    episodeNumber: number
    /** The season the torrent's name gives (0 or missing: none) */
    season?: number
    /** The season the metadata gives the anime, for a collection whose name does not say which one (0 or missing: unknown) */
    entrySeason?: number
    /** The anime's number of episodes (0 or missing: unknown); needed to read absolute numbering */
    episodeCount?: number
    /** The episodes of the seasons before this entry (the metadata's absolute number of episode 1, less 1; 0: none) */
    absoluteOffset?: number
}

/**
 * Whether a collection numbers on through its seasons (1–48 over two): every number stands in one folder and season only.
 * A collection that counts each season anew ("Season 1/01", "Season 2/01", S01E01 and S02E01) has a number twice.
 */
function numbersOn(episodes: { file: Pick<TorrentDeviceFile, "path">, episode: number, season: number }[]): boolean {
    const places = new Map<number, string>()
    for (const one of episodes) {
        const place = `${one.file.path.slice(0, Math.max(0, one.file.path.length - nameOf(one.file.path).length))}|${one.season}`
        if ((places.get(one.episode) ?? place) !== place) return false
        places.set(one.episode, place)
    }
    return true
}

/**
 * The file of a torrent to stream, and in words how it was found: the one the user chose (`fileIndex`), the only video
 * file, or among the video files that are no extra:
 * - a later season's entry (`absoluteOffset`) in a collection that numbers on through the seasons past the entry's
 *   episode count (1–48, the entry 24 episodes): the number offset + n (before, episode n of the first season won);
 * - else the ones of the wanted season (else of the lowest one, when the names give several) whose number is the episode;
 * - none fits and the numbers go past the anime's episode count: absolute numbering, the n-th episode is the lowest
 *   number + n − 1.
 * Each time the largest of them.
 */
export function fileChoiceOf(files: TorrentDeviceFile[], wanted: FileWanted): { file: TorrentDeviceFile, how: string } | null {
    if (typeof wanted.fileIndex === "number") {
        const file = files.find(one => one.index === wanted.fileIndex)
        return file ? { file, how: "the user's choice" } : null
    }
    const videos = files.filter(isVideo)
    if (videos.length <= 1) return videos[0] ? { file: videos[0], how: "the only video file" } : null
    const read = videos.map(file => ({ file, ...episodeOfName(file.path) }))
    let all = read.filter(one => !one.extra && (one.episode > 0 || (wanted.episodeNumber === 0 && isEpisodeZero(one.file.path))))
    // beside the episodes; a torrent of nothing but specials keeps them
    const main = all.filter(one => one.episode === 0 || !SEASON_ZERO.test(nameOf(one.file.path)))
    if (main.length > 0) all = main
    const largest = (list: typeof all) => list.sort((a, b) => b.file.size - a.file.size)[0]
    const count = wanted.episodeCount ?? 0
    const offset = wanted.absoluteOffset ?? 0
    // a later season in a collection that numbers on: before the seasons are told apart, a season folder of it holds
    // only its own numbers (Season 2/25.mkv)
    if (offset > 0 && count > 0 && wanted.episodeNumber > 0 && wanted.episodeNumber <= count && all.length > 0 && Math.max(...all.map(one => one.episode)) > count && numbersOn(all)) {
        const onward = all.filter(one => one.episode === offset + wanted.episodeNumber)
        if (onward.length > 0) {
            const file = largest(onward)!.file
            return { file, how: `${videos.length} video files, ${read.filter(one => one.extra).length} extras left out, numbered on from earlier seasons (episode ${offset + wanted.episodeNumber} = ${offset} + ${wanted.episodeNumber}), the largest (${amount(file.size)})` }
        }
    }
    let episodes = all
    const seasons = [...new Set(episodes.map(one => one.season).filter(Boolean))].sort((a, b) => a - b)
    const season = [wanted.season, wanted.entrySeason].find(one => !!one && seasons.includes(one)) ?? seasons[0] ?? 0
    if (seasons.length > 0) episodes = episodes.filter(one => one.season === season || (seasons.length === 1 && one.season === 0))
    const counts = `${videos.length} video files, ${read.filter(one => one.extra).length} extras left out${seasons.length > 1 ? `, season ${season} of ${seasons.join("/")}` : ""}`
    const wantedOnes = episodes.filter(one => one.episode === wanted.episodeNumber)
    if (wantedOnes.length > 0) {
        return { file: largest(wantedOnes)!.file, how: `${counts}, ${wantedOnes.length} ${wantedOnes.length === 1 ? "copy" : "copies"} of the episode, the largest (${amount(largest(wantedOnes)!.file.size)})` }
    }
    if (!count || wanted.episodeNumber > count || episodes.length === 0) return null
    const numbers = episodes.map(one => one.episode)
    const lowest = Math.min(...numbers)
    if (lowest <= 1 || Math.max(...numbers) <= count) return null
    const absolute = episodes.filter(one => one.episode === lowest + wanted.episodeNumber - 1)
    if (absolute.length === 0) return null
    return { file: largest(absolute)!.file, how: `${counts}, absolute numbering from ${lowest} (episode count ${count}), the largest (${amount(largest(absolute)!.file.size)})` }
}

/**
 * The video files of these episodes of the anime ("only missing episodes"), numbered as `fileChoiceOf` reads them: on
 * from the earlier seasons, else by their own number, else counted from the lowest one past the anime's episode count.
 */
export function episodeFilesOf<T extends { path: string, episode: number, season: number, extra: boolean }>(videos: T[], episodes: number[], { episodeCount, absoluteOffset }: Numbering): T[] {
    const kept = videos.filter(one => !one.extra)
    const main = kept.filter(one => one.episode === 0 || !SEASON_ZERO.test(nameOf(one.path)))
    const all = main.length > 0 ? main : kept
    const numbered = all.filter(one => one.episode > 0)
    const highest = Math.max(0, ...numbered.map(one => one.episode))
    const past = episodeCount > 0 && highest > episodeCount
    if (past && absoluteOffset > 0 && numbersOn(numbered.map(one => ({ file: one, episode: one.episode, season: one.season })))) {
        const onward = numbered.filter(one => episodes.includes(one.episode - absoluteOffset))
        if (onward.length > 0) return onward
    }
    const own = all.filter(one => episodes.includes(one.episode))
    if (own.length > 0 || !past) return own
    const lowest = Math.min(...numbered.map(one => one.episode))
    return lowest > 1 ? numbered.filter(one => episodes.includes(one.episode - lowest + 1)) : []
}

/** The file of a torrent to stream (`fileChoiceOf` without the words) */
export function chooseFile(files: TorrentDeviceFile[], wanted: FileWanted): TorrentDeviceFile | null {
    return fileChoiceOf(files, wanted)?.file ?? null
}

export type Numbering = Required<Pick<FileWanted, "episodeCount" | "absoluteOffset">> & Pick<FileWanted, "entrySeason">
