// geschrieben nach: preview.ts (von dort herausgelöst), plan.ts und hls.ts, RFC 9110 §8.6 (Content-Length) und §14.4 (Content-Range); kein Server-Quelltext

import type { LoaderPart } from "../download/loader"
import { type HlsMedia, secondsOf } from "./hls"
import { answerOf, sizeInPieces, type Stream, type StreamCore } from "./plan"
import type { Direct } from "./types"

/** So many segments stand for the picture, and for the sound, whose data rate hardly changes */
const PICTURE_SAMPLES = 10
/** Ten can be a fifth off where an opening is larger than the rest. Without a data rate to go by it takes more. */
const LONE_PICTURE_SAMPLES = 24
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

/** About how many bytes an episode has, its own sound included, without loading it; 0: its source does not say */
export async function sizeOfStream(core: StreamCore, source: Direct, stream: Stream): Promise<number> {
    if (!stream.picture) return stream.length || sizeInPieces(core, source.url, source.headers)
    const byRate = stream.average * secondsOf(stream.playlist) / 8
    const [picture, sound] = await Promise.all([
        bytesOf(core, stream.picture, source.headers, byRate ? PICTURE_SAMPLES : LONE_PICTURE_SAMPLES),
        stream.sound ? bytesOf(core, stream.sound.media, source.headers, SOUND_SAMPLES) : 0,
    ])
    const measured = picture > 0 ? picture + sound : 0
    if (byRate === 0 || stream.picture.parts.every(part => part.range)) return measured
    if (measured === 0) return byRate
    // some playlists leave a separate sound out of the average: the closer of the two it is
    const silent = sound > 0 && Math.abs(byRate - picture) < Math.abs(byRate - measured)
    // a true average is exact, but some playlists name one that is far too low: only the segments tell
    return Math.abs(byRate - (silent ? picture : measured)) < 0.35 * (silent ? picture : measured) ? byRate + (silent ? sound : 0) : measured
}
