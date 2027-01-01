// geschrieben nach: docs/EIGENER-KERN.md §4m (Quelle über die Erweiterung) und §4o (Lader), RFC 9110 §10.2.3 (Retry-After); kein Server-Quelltext

import { type LoaderPart, type LoaderRequest, retryAfterMs, worthAnotherTry } from "../download/loader"
import { CoreError } from "../errors"
import type { CoreEnvironment } from "../registry"
import { chooseAudio, chooseVariant, HlsUnavailable, isMasterPlaylist, readMaster, readMedia } from "./hls"
import { heightOf, isHls, isVideoFile, qualityName, sourcesInOrder } from "./quality"
import { isRecord, text } from "../values"
import type { Direct, OfflineFailure, OfflineItem, OfflineSubtitle, Row, Service, Subtitle } from "./types"

/** A playlist that does not answer for this long counts as a broken connection */
const PLAYLIST_PATIENCE_MS = 30_000

export function headersOf(value: unknown): Record<string, string> {
    return isRecord(value) ? Object.fromEntries(Object.entries(value).map(([name, field]) => [name, String(field)])) : {}
}

export function subtitlesOf(value: unknown): Subtitle[] {
    return (Array.isArray(value) ? value : []).filter(isRecord).filter(subtitle => /^https?:\/\//i.test(text(subtitle.url)))
        .map(subtitle => ({ url: text(subtitle.url), language: text(subtitle.language), isDefault: subtitle.isDefault === true }))
}

/** The ending of an address's file when it is one of the known ones, else the fallback */
function endingOf(address: string, known: string[], fallback: string): string {
    const ending = /\.([a-z0-9]{2,4})$/i.exec(address.split(/[?#]/)[0]!)?.[1]?.toLowerCase() ?? ""
    return known.includes(ending) ? ending : fallback
}

const SUBTITLE_KINDS: Record<string, string> = { vtt: "text/vtt", srt: "application/x-subrip", ass: "text/x-ssa", ssa: "text/x-ssa" }

class SourceRefused extends Error {
    readonly status: number
    /** The wait the source asked for (Retry-After) in milliseconds, 0 when it named none */
    readonly wait: number

    constructor(status: number, wait: number) {
        super(`the source answered ${status}`)
        this.name = "SourceRefused"
        this.status = status
        this.wait = wait
    }
}

async function playlistOf(core: Pick<CoreEnvironment, "fetch" | "now">, url: string, headers: Record<string, string>): Promise<string> {
    const patience = new AbortController()
    const timer = setTimeout(() => patience.abort(), PLAYLIST_PATIENCE_MS)
    try {
        const answer = await core.fetch(url, { method: "GET", headers, signal: patience.signal })
        if (answer.status < 200 || answer.status >= 300) throw new SourceRefused(answer.status, retryAfterMs(answer.headers.get("retry-after"), core.now()) ?? 0)
        return await answer.text()
    }
    finally {
        clearTimeout(timer)
    }
}

/** What an address answers, without reading it; status 0: no answer */
async function answerOf(core: Pick<CoreEnvironment, "fetch">, method: "GET" | "HEAD", url: string, headers: Record<string, string>): Promise<{ status: number, type: string }> {
    const patience = new AbortController()
    const timer = setTimeout(() => patience.abort(), PLAYLIST_PATIENCE_MS)
    try {
        const answer = await core.fetch(url, { method, headers, signal: patience.signal })
        return { status: answer.status, type: answer.headers.get("content-type") ?? "" }
    }
    catch {
        return { status: 0, type: "" }
    }
    finally {
        clearTimeout(timer)
    }
}

/** A plain file comes in pieces of this size, several at once; one of less than two pieces comes as it is */
const PIECE_BYTES = 4 * 1024 ** 2

/** The size of a file whose source gives any piece of it (RFC 9110 §14.4); 0: it gives only the whole file */
async function sizeInPieces(core: Pick<CoreEnvironment, "fetch">, url: string, headers: Record<string, string>): Promise<number> {
    const patience = new AbortController()
    const timer = setTimeout(() => patience.abort(), PLAYLIST_PATIENCE_MS)
    try {
        const answer = await core.fetch(url, { method: "GET", headers: { ...headers, Range: "bytes=0-0" }, signal: patience.signal })
        return answer.status === 206 ? Number(/^bytes 0-0\/(\d+)$/i.exec(answer.headers.get("content-range")?.trim() ?? "")?.[1] ?? 0) : 0
    }
    catch {
        return 0
    }
    finally {
        clearTimeout(timer)
        // a source that answers with the whole file must not send it
        patience.abort()
    }
}

const PICTURE_ENDINGS = ["jpg", "jpeg", "png", "webp", "avif", "gif"]

export type Picture = { field: "coverAsset" | "bannerAsset" | "episodeImageAsset", url: string, name: string }

/**
 * The pictures an episode names, with the names they are saved under in `artwork/`. Every episode has its own, so two
 * episodes of one anime that load at the same time never write the same file, and removing one takes only its own.
 */
export function picturesOf(item: OfflineItem): Picture[] {
    const named: [Picture["field"], string, string | undefined][] = [["coverAsset", "cover", item.coverUrl], ["bannerAsset", "banner", item.bannerUrl], ["episodeImageAsset", "episode", item.episodeImageUrl]]
    return named.flatMap(([field, kind, url]) => url && /^https?:\/\//i.test(url) ? [{ field, url, name: `${item.id}-${kind}.${endingOf(url, PICTURE_ENDINGS, "jpg")}` }] : [])
}

/** The language of a stream's own sound as the screens name it, when it is the one that was asked for; else "" */
function soundLanguage(language: string, dubbed: boolean): string {
    const wanted = dubbed ? ["de", "ger", "deu"] : ["ja", "jp"]
    return wanted.some(start => language.toLowerCase().startsWith(start)) ? wanted[0]! : ""
}

/** The host of an address, which stands for its source */
export const hostOf = (url: string): string => /^https?:\/\/([^/?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? ""

/** The quality the user asked for; the item names the loaded one once its files were found */
export const wantedQuality = (row: Row): string => row.source.wanted ?? row.item.quality

/** The provider's source for the episode (quality.ts chooseSource) and the label of its quality */
async function providerSource(s: Service, row: Row): Promise<Direct & { label: string, server: string, others: number }> {
    const item = row.item
    const answer = await s.environment.sources({
        mediaId: item.mediaId,
        provider: item.provider,
        episodeNumber: Number(item.episode),
        dubbed: item.dubbed,
        server: item.server,
        // after a failure the addresses the core kept may be the reason
        refresh: row.tries > 0,
    })
    const sources = (isRecord(answer) && Array.isArray(answer.videoSources) ? answer.videoSources : []).filter(isRecord)
    const named = sourcesInOrder(sources, item.server, wantedQuality(row))
    const awake = named.filter(source => (s.resting.get(hostOf(text(source.url))) ?? 0) <= s.environment.core.now())
    const usable = awake.length > 0 ? awake : named
    // those before it refused; the last one is asked again when none is left
    const place = Math.min(row.source.spare ?? 0, usable.length - 1)
    const chosen = usable[place]
    if (!chosen) throw new CoreError(`${item.provider}: no video sources found for episode ${item.episode}`, 404)
    return { url: text(chosen.url), type: text(chosen.type), headers: headersOf(chosen.headers), subtitles: subtitlesOf(chosen.subtitles), label: text(chosen.quality), server: text(chosen.server), others: usable.length - 1 - place }
}

/**
 * What the parts of a run belong to: the loader keeps finished ones by their number alone, so parts of another source
 * or quality would end up in one file. The provider's addresses stay out of it: a new one with another token is the
 * same source. The player's own address never changes, its query aside.
 */
function markOf(row: Row, source: Direct & { server: string, label: string }, height: number, bandwidth: number, parts: LoaderPart[], subtitles: OfflineSubtitle[]): string {
    const from = row.source.direct ? row.source.direct.url.split(/[?#]/)[0]! : JSON.stringify([row.item.provider, source.server, source.label])
    const shape = [from, height, bandwidth, ...subtitles.map(subtitle => subtitle.language), ...parts.map(part => `${part.path!.slice(part.path!.lastIndexOf("/") + 1)} ${part.weight ?? ""} ${part.range?.length ?? ""}`)].join("\n")
    let hash = 0x811c9dc5
    for (let i = 0; i < shape.length; i++) hash = Math.imul(hash ^ shape.charCodeAt(i), 0x01000193) >>> 0
    return `${parts.length}-${shape.length}-${hash.toString(36)}`
}

/**
 * The loader's request for an episode, the names its files will have and the quality they have. The subtitles come first: they are small, and
 * the bar then runs with the picture's parts to its end.
 */
export async function planOf(s: Service, row: Row): Promise<{ request: LoaderRequest, files: OfflineItem["files"], audioLanguage: string, quality: string, mark: string, others: number, host: string }> {
    const { core, device } = s.environment
    const item = row.item
    const source = row.source.direct ? { ...row.source.direct, label: wantedQuality(row), server: "", others: 0 } : await providerSource(s, row)
    let height = heightOf(source.label)
    let bandwidth = 0
    const folder = `${device.root}/episodes/${item.id}`
    const parts: LoaderPart[] = []
    const files: OfflineItem["files"] = {}
    const subtitles = source.subtitles.map((subtitle, index) => {
        const ending = endingOf(subtitle.url, Object.keys(SUBTITLE_KINDS), "vtt")
        const file = `subtitle-${index}.${ending}`
        // a dead one must not end the episode's download: the loader passes it over, queue.ts `finish` lists what came
        parts.push({ url: subtitle.url, path: `${folder}/${file}`, weight: 0, extra: true, headers: source.headers })
        return { file, language: subtitle.language, label: subtitle.language, default: subtitle.isDefault, mime: SUBTITLE_KINDS[ending]! }
    })
    if (subtitles.length > 0) files.subtitles = subtitles

    let audioLanguage = ""
    const answer = isHls(source) ? null : await answerOf(core, "HEAD", source.url, source.headers)
    // an error page that calls itself fine: kept, it would be a "ready" episode that no player opens
    if (answer?.status === 200 && /text\/html/i.test(answer.type)) throw new SourceRefused(410, 0)
    // an address that names no file may still be a playlist: what it answers tells
    if (!answer || (!isVideoFile(source.url) && /mpegurl/i.test(answer.type))) {
        await core.pause("offline: playlist")
        let address = source.url
        let playlist = await playlistOf(core, address, source.headers)
        let sound: { parts: LoaderPart[], ending: string } | null = null
        if (isMasterPlaylist(playlist)) {
            const master = readMaster(playlist, address)
            const variant = chooseVariant(master.variants, wantedQuality(row))
            if (!variant) throw new HlsUnavailable("the playlist names no stream")
            if (variant.height > 0) height = variant.height
            bandwidth = variant.bandwidth
            const rendition = chooseAudio(master, variant, item.dubbed)
            address = variant.url
            playlist = await playlistOf(core, address, source.headers)
            if (rendition) {
                const list = await playlistOf(core, rendition.url, source.headers)
                // reading a list of some hundred segments is a piece of its own (the first after the app's start took 14.7 ms with the picture's list and the request in one)
                await core.pause("offline: sound parts")
                const media = readMedia(list, rendition.url)
                sound = { parts: media.parts, ending: media.hasMap ? "m4a" : endingOf(media.parts[0]!.url, ["aac", "mp3"], "ts") }
                audioLanguage = soundLanguage(rendition.language, item.dubbed)
            }
        }
        await core.pause("offline: parts")
        const media = readMedia(playlist, address)
        await core.pause("offline: request")
        files.video = `video.${media.hasMap ? "mp4" : "ts"}`
        for (const part of media.parts) parts.push({ ...part, path: `${folder}/${files.video}` })
        if (sound) {
            files.audio = `audio.${sound.ending}`
            for (const part of sound.parts) parts.push({ ...part, path: `${folder}/${files.audio}` })
        }
    }
    else {
        files.video = `video.${endingOf(source.url, ["mp4", "mkv", "webm", "m4v", "mov"], "mp4")}`
        const path = `${folder}/${files.video}`
        const size = await sizeInPieces(core, source.url, source.headers)
        if (size < 2 * PIECE_BYTES) parts.push({ url: source.url, path })
        else for (let from = 0; from < size; from += PIECE_BYTES) parts.push({ url: source.url, path, range: { from, length: Math.min(PIECE_BYTES, size - from) } })
    }
    const mark = markOf(row, source, height, bandwidth, parts, subtitles)
    // the pictures last: the episode does not wait for them, and it is ready without them when their source gives none
    for (const picture of picturesOf(item)) parts.push({ url: picture.url, path: `${device.root}/artwork/${picture.name}`, weight: 0, extra: true })
    const title = [item.title, item.episode ? `Episode ${item.episode}` : ""].filter(Boolean).join(" · ") || "Download"
    return {
        files,
        audioLanguage,
        quality: qualityName(height),
        mark,
        others: source.others,
        host: hostOf(source.url),
        request: { id: item.id, url: parts[0]!.url, headers: source.headers, path: `${folder}/${files.video}`, title, parts, continueParts: true },
    }
}

/** The words of an error, those of its cause first: the database's own error names the whole statement */
export const wordsOf = (error: unknown): string => error instanceof Error ? (error.cause instanceof Error ? error.cause.message : error.message) : String(error)

/** What went wrong while finding the files, as the screens' failure, and whether a later try may heal it */
export function planFailure(error: unknown, row: Row): { failure: OfflineFailure, again: boolean, wait?: number } {
    if (error instanceof HlsUnavailable) return { failure: "SOURCE_UNAVAILABLE", again: false }
    if (error instanceof SourceRefused) return { failure: "SOURCE_REFUSED", again: refusedAgain(row, error.status), wait: error.wait }
    // the provider has no such episode or no source; its site or extension failing may be over in a moment
    if (error instanceof CoreError) return { failure: "SOURCE_UNAVAILABLE", again: !finalAnswer(error) && worthAnotherTry({ kind: "SOURCE_REFUSED", httpStatus: error.status }) }
    // the core's own notes or the loader's found no room
    if (/disk is full|no space left/i.test(wordsOf(error))) return { failure: "STORAGE_FULL", again: false }
    // fetch could not reach the source, or the patience ran out; Expo's fetch, the app's on the device, throws a plain Error for both
    if (error instanceof TypeError || (error instanceof Error && (error.name === "AbortError" || error.message.startsWith("fetch failed")))) return { failure: "CONNECTION", again: true }
    return { failure: "UNKNOWN", again: false }
}

/**
 * Whether a provider's failure stays one although its status is a 5xx: a site that asks for a human check
 * (streams/onlinestream.ts NEEDS_USER_TEXT), and an extension's own error (500) whose words say that there is nothing.
 */
function finalAnswer(error: CoreError): boolean {
    if (/human check/i.test(error.message)) return true
    return error.status === 500 && /\b(?:401|403|404|410)\b|not found|\bno (?:\w+ )?(?:episode|source|video|server|stream|match)|ran out of memory|went too deep/i.test(error.message)
}

/**
 * A refusal that describes the moment is tried again (loader.ts). Any other refusal of an address the provider gave
 * gets one new try with a freshly asked source: such addresses run out. Refused again, it is the turn of the provider's
 * next source (queue.ts `failed`). The player's own address cannot be asked anew.
 */
export function refusedAgain(row: Row, status: number | null): boolean {
    return worthAnotherTry({ kind: "SOURCE_REFUSED", httpStatus: status }) || (!row.source.direct && (row.tries === 0 || (row.source.others ?? 0) > 0))
}
