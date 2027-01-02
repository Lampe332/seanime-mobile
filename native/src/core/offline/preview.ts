// geschrieben nach: dem Vertrag der Vorschau (Auftrag „Qualität ehrlich zeigen“), plan.ts und hls.ts, RFC 9110 §8.6 (Content-Length) und §14.4 (Content-Range); kein Server-Quelltext

import { CoreError } from "../errors"
import { recordOf, text } from "../values"
import { isMasterPlaylist, readMaster, secondsOf } from "./hls"
import { chosenOf, headersOf, playlistOf, sourcesFor, type StreamCore, streamOf } from "./plan"
import { heightOf, isHls, qualityName } from "./quality"
import { serviceOf } from "./service"
import { sizeOfStream } from "./size"
import type { OfflineEnvironment, Row } from "./types"

/** One of the heights an episode can be had in and about how many bytes it then has; height 0: the source does not name it, bytes null: nor how long it is. subtitled: with subtitles of its own to switch on */
export type OfflineChoice = { height: number, bytes: number | null, subtitled: boolean }
/** The highest first; the same height never twice */
export type OfflinePreview = { choices: OfflineChoice[] }

/** So long the provider may look for the episode, on a slow connection too; then the preview fails, and the next one finds what came since */
export const PREVIEW_PATIENCE_MS = 12_000
/** After that the sizes have this long: those not known by then stay open */
export const SIZES_PATIENCE_MS = 6_000

/**
 * The quality the provider is asked for. An extension that looks for just the wanted one (Medley) passes the larger ones
 * on its way to a small one, but not the other way round; all others name everything they have anyway.
 */
const ASKED = "480p"

/** The same step of the ladder: many videos are some lines off (1072 for 1080) */
const isSameStep = (one: number, other: number) => Math.abs(one - other) <= Math.max(one, other) * 0.05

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
 * POST /api/v1/mobile-offline/preview: in which heights an episode can be saved and about how big it is in each. Every
 * height goes through the choice of the download itself (plan.ts), which then finds the same answer kept
 * (streams/onlinestream.ts `saves`). It loads no video and changes nothing in the queue.
 */
export async function offlinePreview(environment: OfflineEnvironment, body: unknown): Promise<OfflinePreview> {
    const request = recordOf(body)
    const { mediaId, episodeNumber } = request
    const provider = text(request.provider)
    if (typeof mediaId !== "number" || !Number.isInteger(mediaId) || mediaId <= 0) throw new CoreError("mediaId is required", 400)
    if (typeof episodeNumber !== "number" || !Number.isInteger(episodeNumber) || episodeNumber < 0) throw new CoreError("episodeNumber is required", 400)
    if (provider === "") throw new CoreError("provider is required", 400)
    const dubbed = request.dubbed === true

    const end = new AbortController()
    const core = endingWith(environment.core, end.signal)
    const timers: ReturnType<typeof setTimeout>[] = []
    const after = (ms: number) => new Promise<null>(resolve => void timers.push(setTimeout(() => resolve(null), ms)))
    // a row the queue never sees
    const rowFor = (quality: string): Row => ({
        item: { id: "preview", key: "preview", status: "queued", ready: false, mediaId, provider, episode: String(episodeNumber), dubbed, quality, server: text(request.server), audioLanguage: "", progress: 0, bytes: 0, position: 0, files: {}, order: 0, metadataSaved: false },
        source: {},
        tries: 0,
        retryAt: 0,
    })
    try {
        const s = await serviceOf(environment)
        const sources = await Promise.race([sourcesFor(s, rowFor(ASKED)), after(PREVIEW_PATIENCE_MS)])
        if (!sources) throw new CoreError("the source takes too long", 504)
        const late = after(SIZES_PATIENCE_MS)
        const { ofServer } = chosenOf(s, rowFor(ASKED), sources)
        const named = (await Promise.all(ofServer.map(async source => {
            const height = heightOf(text(source.quality))
            if (height > 0 || !isHls(source)) return [height]
            return await Promise.race([heightsBehind(core, source).catch(() => []), late]) ?? []
        }))).flat().filter(height => height > 0).sort((one, other) => other - one)
        const heights = named.filter((height, index) => index === 0 || !isSameStep(height, named[index - 1]!))

        const choiceOf = async (height: number): Promise<OfflineChoice> => {
            const quality = qualityName(height)
            const source = chosenOf(s, rowFor(quality), sources)
            const subtitled = source.subtitles.length > 0
            const stream = await streamOf(core, source, quality, dubbed)
            const size = await Promise.race([sizeOfStream(core, source, stream), late.then(() => stream.average * secondsOf(stream.playlist) / 8)])
            return { height: stream.height || height, bytes: Math.round(size) || null, subtitled }
        }
        const choices = await Promise.all((heights.length > 0 ? heights : [0]).map(async height =>
            await Promise.race([choiceOf(height).catch(() => null), late]) ?? { height, bytes: null, subtitled: chosenOf(s, rowFor(qualityName(height)), sources).subtitles.length > 0 }))
        // a source may bring another height than its label says
        return { choices: choices.sort((one, other) => other.height - one.height).filter((choice, index, all) => index === 0 || !isSameStep(choice.height, all[index - 1]!.height)) }
    }
    finally {
        timers.forEach(clearTimeout)
        end.abort()
    }
}
