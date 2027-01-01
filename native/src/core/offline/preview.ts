// geschrieben nach: dem Vertrag der Vorschau (Auftrag „Qualität ehrlich zeigen“), plan.ts und hls.ts, RFC 9110 §8.6 (Content-Length) und §14.4 (Content-Range); kein Server-Quelltext

import type { LoaderPart } from "../download/loader"
import { CoreError } from "../errors"
import { recordOf, text } from "../values"
import { type HlsMedia, isMasterPlaylist, readMaster, secondsOf } from "./hls"
import { answerOf, headersOf, playlistOf, providerSource, sizeInPieces, type Stream, type StreamCore, streamOf } from "./plan"
import { heightOf, isHls, qualityName } from "./quality"
import { serviceOf } from "./service"
import type { Direct, OfflineEnvironment, Row } from "./types"

/** heights: what the episode can be had in from the server, the highest first; empty: not known for sure. bytes: about, null: not known */
export type OfflinePreview = { quality: string, heights: number[], bytes: number | null }

/** The whole preview ends after this long: with what is known by then, or as a failure */
export const PREVIEW_PATIENCE_MS = 6_000

/** So many segments stand for the picture, and for the sound, whose data rate hardly changes */
const PICTURE_SAMPLES = 10
const SOUND_SAMPLES = 2

/** The length of an address in bytes without loading it; 0: it does not say */
async function lengthOf(core: StreamCore, url: string, headers: Record<string, string>): Promise<number> {
    const answer = await answerOf(core, "HEAD", url, headers)
    return answer.status === 200 && answer.length > 0 && !/text\/html/i.test(answer.type) ? answer.length : sizeInPieces(core, url, headers)
}

/** `count` of the parts, spread evenly and none at the very ends: the last segment is often a short one */
export function samplesOf<T>(parts: T[], count: number): T[] {
    if (parts.length <= count) return parts
    return Array.from({ length: count }, (_, index) => parts[Math.floor((index + 0.5) * parts.length / count)]!)
}

/** About how many bytes the parts of a playlist have; 0: none of the samples said its length */
async function bytesOf(core: StreamCore, media: HlsMedia, headers: Record<string, string>, samples: number): Promise<number> {
    if (media.parts.every(part => part.range)) return media.parts.reduce((sum, part) => sum + part.range!.length, 0)
    // the initialization section is small and not like the others
    const segments = media.hasMap ? media.parts.slice(1) : media.parts
    const sizeOf = async (part: LoaderPart) => part.range?.length ?? lengthOf(core, part.url, headers)
    const sizes = (await Promise.all(samplesOf(segments, samples).map(sizeOf))).filter(size => size > 0)
    return sizes.length > 0 ? sizes.reduce((sum, size) => sum + size, 0) / sizes.length * segments.length : 0
}

async function measured(core: StreamCore, source: Direct, stream: Stream): Promise<number> {
    if (!stream.picture) return stream.length || sizeInPieces(core, source.url, source.headers)
    const [picture, sound] = await Promise.all([
        bytesOf(core, stream.picture, source.headers, PICTURE_SAMPLES),
        stream.sound ? bytesOf(core, stream.sound.media, source.headers, SOUND_SAMPLES) : 0,
    ])
    return picture > 0 ? picture + sound : 0
}

/** The heights of the main playlist behind a source that names none itself: another wish would take it */
async function heightsBehind(core: StreamCore, source: Record<string, unknown>): Promise<number[]> {
    const url = text(source.url)
    const playlist = await playlistOf(core, url, headersOf(source.headers))
    return isMasterPlaylist(playlist) ? readMaster(playlist, url).variants.map(variant => variant.height).filter(height => height > 0) : []
}

/** The core's fetch, which also ends when the preview does */
function endingWith(core: StreamCore, end: AbortSignal): StreamCore {
    return {
        now: () => core.now(),
        pause: what => core.pause(what),
        fetch: async (url, init) => {
            const both = new AbortController()
            const stop = () => both.abort()
            if (end.aborted || init.signal.aborted) stop()
            end.addEventListener("abort", stop)
            init.signal.addEventListener("abort", stop)
            return core.fetch(url, { ...init, signal: both.signal })
        },
    }
}

/**
 * POST /api/v1/mobile-offline/preview: in which quality an episode would be saved now and about how big it is. It takes
 * the sources and the choice of the download itself (plan.ts), loads no video and changes nothing in the queue.
 */
export async function offlinePreview(environment: OfflineEnvironment, body: unknown): Promise<OfflinePreview> {
    const request = recordOf(body)
    const { mediaId, episodeNumber } = request
    const provider = text(request.provider)
    if (typeof mediaId !== "number" || !Number.isInteger(mediaId) || mediaId <= 0) throw new CoreError("mediaId is required", 400)
    if (typeof episodeNumber !== "number" || !Number.isInteger(episodeNumber) || episodeNumber < 0) throw new CoreError("episodeNumber is required", 400)
    if (provider === "") throw new CoreError("provider is required", 400)
    const quality = text(request.quality) || "Auto"
    const dubbed = request.dubbed === true

    const end = new AbortController()
    const core = endingWith(environment.core, end.signal)
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<null>(resolve => {
        timer = setTimeout(() => resolve(null), PREVIEW_PATIENCE_MS)
    })
    const find = async () => {
        const s = await serviceOf(environment)
        // a row the queue never sees
        const row: Row = {
            item: { id: "preview", key: "preview", status: "queued", ready: false, mediaId, provider, episode: String(episodeNumber), dubbed, quality, server: text(request.server), audioLanguage: "", progress: 0, bytes: 0, position: 0, files: {}, order: 0, metadataSaved: false },
            source: {},
            tries: 0,
            retryAt: 0,
        }
        const source = await providerSource(s, row)
        return { source, stream: await streamOf(core, source, quality, dubbed) }
    }
    try {
        const found = await Promise.race([find(), late])
        if (!found) throw new CoreError("the source takes too long", 504)
        const { source, stream } = found
        const unread = source.ofServer.find(other => text(other.url) !== source.url && isHls(other) && heightOf(text(other.quality)) === 0)
        const [size, behind] = await Promise.all([
            Promise.race([measured(core, source, stream), late]),
            unread ? Promise.race([heightsBehind(core, unread).catch(() => null), late]) : [],
        ])
        const labelled = source.ofServer.filter(other => text(other.url) !== source.url).map(other => heightOf(text(other.quality)))
        const heights = [...labelled, ...(stream.heights?.length ? stream.heights : [stream.height]), ...(behind ?? [])].filter(height => height > 0)
        const byRate = stream.average * secondsOf(stream.playlist) / 8
        return {
            quality: qualityName(stream.height),
            // a playlist that did not answer may hold more
            heights: behind ? [...new Set(heights)].sort((a, b) => b - a) : [],
            bytes: Math.round(size || byRate) || null,
        }
    }
    finally {
        clearTimeout(timer)
        end.abort()
    }
}
