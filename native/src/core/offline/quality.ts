// geschrieben nach: den App-Typen StreamVideo und SavedMediaItem (native/src/api/types); kein Server-Quelltext

import { text } from "../values"

/*
 * Which of a provider's sources a download takes for the wanted quality, and what can be said about its height. The
 * queue (offline.ts) and the download sheet of the stream page use the same rules, so the sheet names what is loaded.
 */

type Labelled = { url?: unknown, server?: unknown, quality?: unknown, type?: unknown }

/** The height a source's label names ("1080p", "Sub - 480p", "1280x720", "720"); 0: it names none */
export function heightOf(label: string): number {
    const found = /(?:^|\D)(\d{3,4})p(?![a-z])/i.exec(label) ?? /\d{3,4}\s?x\s?(\d{3,4})(?!\d)/i.exec(label) ?? /^\s*(\d{3,4})\s*$/.exec(label)
    return Number(found?.[1] ?? 0)
}

/** A height as the saved episode and the screens name it; without one it is "Auto" */
export const qualityName = (height: number): string => height > 0 ? `${height}p` : "Auto"

const VIDEO_FILE = /\.(?:mp4|mkv|webm|m4v|mov)$/i

/** Whether an address names a video file itself */
export const isVideoFile = (url: string): boolean => VIDEO_FILE.test(url.split(/[?#]/)[0]!)

/** An HLS playlist by its type, or by the playlist its address names; a proxy's address carries that one inside its query */
export const isHls = (source: Labelled): boolean => source.type === "m3u8" || source.type === "hls" || (/\.m3u8(?![a-z0-9])/i.test(text(source.url)) && !isVideoFile(text(source.url)))

/**
 * The source for the wanted quality, of the wanted server when it has one: the same label, else the same height, else
 * "auto"/"default" without a height of its own, else the nearest height (the highest below the wanted one, then the lowest above it).
 */
export function chooseSource<T extends Labelled>(sources: T[], server: string, quality: string): T | undefined {
    const usable = sources.filter(source => text(source.url) !== "")
    const ofServer = server === "" ? usable : usable.filter(source => text(source.server) === server)
    const pool = ofServer.length > 0 ? ofServer : usable
    const label = quality.toLowerCase()
    const height = heightOf(quality)
    const named = pool.find(source => text(source.quality).toLowerCase() === label)
        ?? (height > 0 ? pool.find(source => heightOf(text(source.quality)) === height) : undefined)
        ?? pool.find(source => /auto|default/i.test(text(source.quality)) && (height === 0 || heightOf(text(source.quality)) === 0))
    if (named || height === 0) return named ?? pool[0]
    const heights = pool.map(source => heightOf(text(source.quality))).filter(other => other > 0)
    const below = heights.filter(other => other < height)
    const nearest = below.length > 0 ? Math.max(...below) : Math.min(...heights)
    return pool.find(source => heightOf(text(source.quality)) === nearest) ?? pool[0]
}

/**
 * The sources a download may take, the best first: what `chooseSource` names, then what it names without that one. Another
 * server only where the sources do not name their language: a server may stand for one, and a download never changes it.
 */
export function sourcesInOrder<T extends Labelled & { audioLanguages?: unknown }>(sources: T[], server: string, quality: string): T[] {
    const first = chooseSource(sources, server, quality)
    const ordered: T[] = []
    let left = first ? sources.filter(source => source.server === first.server || !(first.audioLanguages || source.audioLanguages)) : []
    for (let next = first; next; next = chooseSource(left, text(next.server), quality)) {
        const taken = next
        ordered.push(taken)
        left = left.filter(source => source.url !== taken.url)
    }
    return ordered
}

/**
 * The quality a download of these sources will have, as far as their labels tell it for sure; null: only the files will
 * show it. An HLS address may hold several streams, its label is sure only where it names the wanted height.
 */
export function sureQuality(sources: Labelled[], server: string, quality: string): string | null {
    const source = chooseSource(sources, server, quality)
    const height = heightOf(text(source?.quality))
    if (!source || height === 0 || (isHls(source) && height !== heightOf(quality))) return null
    return qualityName(height)
}
