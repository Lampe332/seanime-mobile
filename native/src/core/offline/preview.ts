// geschrieben nach: dem Vertrag der Vorschau (Auftrag „Qualität ehrlich zeigen“), plan.ts und hls.ts, RFC 9110 §8.6 (Content-Length) und §14.4 (Content-Range); kein Server-Quelltext

import { CoreError } from "../errors"
import { recordOf, text } from "../values"
import { isMasterPlaylist, readMaster, secondsOf } from "./hls"
import { headersOf, playlistOf, providerSource, type StreamCore, streamOf } from "./plan"
import { heightOf, isHls, qualityName } from "./quality"
import { serviceOf } from "./service"
import { sizeOfStream } from "./size"
import type { OfflineEnvironment, Row } from "./types"

/** heights: what the episode can be had in from the server, the highest first; empty: not known for sure. bytes: about, null: not known */
export type OfflinePreview = { quality: string, heights: number[], bytes: number | null }

/** The whole preview ends after this long: with what is known by then, or as a failure */
export const PREVIEW_PATIENCE_MS = 6_000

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
            Promise.race([sizeOfStream(core, source, stream), late]),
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
