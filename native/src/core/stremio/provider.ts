// geschrieben nach: öffentliche Doku des Stremio-Addon-SDK (https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/requests/defineStreamHandler.md), dem Plan Seanime_Stremio_Streams_Plan.md §4 und den Antwortformen von streams/onlinestream.ts (episodeList, episodeSource); kein Addon-Quelltext

import { CoreError } from "../errors"
import { animeWithEpisodes } from "../library/library"
import { type StreamEnvironment, SOURCES_KEEP_MS, dropKeptAnswer, keptFor, listedEpisode } from "../streams/onlinestream"
import { isTvmazeId } from "../tvmaze/tvmaze"
import { ADDON_NOT_FOUND, STREMIO_PROVIDER_PREFIX, type StoredAddon, storedAddon } from "./addons"
import { ADDON_TIMEOUT, ADDON_UNREACHABLE, STREAMS_TIMEOUT_MS, fetchStreams } from "./client"
import { isRecord } from "../values"
import { idCandidates, pickIds } from "./ids"
import { addonErrorOf, sourcesOfStreams } from "./streams"
import type { Json } from "../values"

/*
 * A stream addon used as an online streaming provider (`stremio-addon:<n>`). It needs no search and no mapping: the
 * addon finds the anime by its ids (ids.ts). The episodes are the app's own main episodes.
 */

export const ADDON_UNKNOWN_ANIME = "This addon does not know this anime"
export const ADDON_NO_STREAMS = "The addon found no streams for this episode"
/** Before an error the addon itself sent instead of streams (addonErrorOf) */
export const ADDON_SAYS = "The addon says: "
export const ADDON_NO_MAPPING = "Not needed for addons: they find the anime by its ID"
export const ADDON_NOT_SUPPORTED = "Stream addons do not support this title"

/** An episode is asked for under at most this many ids, one after the other */
const IDS_MAX = 4
/** The time for all of them; with the metadata before it, it stays under the 60 s of keptFor (WORK_LIMIT_MS) */
export const ALL_IDS_TIMEOUT_MS = 40_000

export function isStremioProvider(id: unknown): boolean {
    return typeof id === "string" && id.startsWith(STREMIO_PROVIDER_PREFIX)
}

function mediaIdOf(request: Json): number {
    const value = request.mediaId
    if (typeof value === "number" && Number.isInteger(value) && isTvmazeId(value)) throw new CoreError(ADDON_NOT_SUPPORTED, 400)
    if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) throw new CoreError("mediaId is required", 400)
    return value
}

async function enabledAddon(environment: StreamEnvironment, id: string): Promise<StoredAddon> {
    const addon = await storedAddon(environment.core, id)
    if (!addon || !addon.enabled) throw new CoreError(ADDON_NOT_FOUND, 404)
    return addon
}

/** POST /api/v1/onlinestream/episode-list for an addon: the anime's main episodes, else 1..its episode count */
export async function stremioEpisodeList(environment: StreamEnvironment, body: unknown) {
    const request = isRecord(body) ? body : {}
    const mediaId = mediaIdOf(request)
    await enabledAddon(environment, String(request.provider))
    const { media, episodes } = await animeWithEpisodes(environment.core, mediaId)
    const byNumber = new Map<number, Json>()
    for (const episode of episodes) {
        if (episode.type === "main" && typeof episode.progressNumber === "number" && episode.progressNumber > 0 && !byNumber.has(episode.progressNumber)) byNumber.set(episode.progressNumber, episode)
    }
    const total = typeof media.episodes === "number" && Number.isInteger(media.episodes) ? media.episodes : 0
    const numbers = byNumber.size > 0 ? [...byNumber.keys()].sort((a, b) => a - b) : Array.from({ length: Math.max(0, total) }, (_, index) => index + 1)
    return { episodes: numbers.map(number => listedEpisode({ id: String(number), number, url: "" }, byNumber.get(number), media)), media }
}

/**
 * The addon's answer for the first of `ids` it has streams for. An empty answer or a refused id leads to the next one; an
 * addon that is late or cannot be reached ends it. "No streams" is said only when every asked id was answered empty.
 */
async function firstStreams(environment: StreamEnvironment, addon: StoredAddon, ids: { type: string, id: string }[]) {
    const { fetch, now } = environment.core
    const end = now() + ALL_IDS_TIMEOUT_MS
    let refused: CoreError | null = null
    for (const { type, id } of ids.slice(0, IDS_MAX)) {
        const left = end - now()
        if (left <= 0) throw refused ?? new CoreError(ADDON_TIMEOUT, 504)
        try {
            const streams = await fetchStreams(fetch, addon.url, type, id, Math.min(STREAMS_TIMEOUT_MS, left))
            const found = sourcesOfStreams(streams, addon.name)
            if (found.videoSources.length > 0 || found.torrents.length > 0) return found
            const said = addonErrorOf(streams)
            if (said) refused ??= new CoreError(`${ADDON_SAYS}${said}`, 502)
        }
        catch (error) {
            if (!(error instanceof CoreError) || error.message === ADDON_TIMEOUT || error.message === ADDON_UNREACHABLE) throw error
            refused ??= error
        }
    }
    throw refused ?? new CoreError(ADDON_NO_STREAMS, 404)
}

/**
 * POST /api/v1/onlinestream/episode-source for an addon: the answer of episodeSource plus `torrents`. Kept for
 * SOURCES_KEEP_MS under `stremio-addon:<n>|<mediaId>|source|<ep>`; `refresh` asks anew, a failure is not kept.
 */
export async function stremioEpisodeSource(environment: StreamEnvironment, body: unknown) {
    const request = isRecord(body) ? body : {}
    const mediaId = mediaIdOf(request)
    const number = request.episodeNumber
    if (typeof number !== "number" || !Number.isFinite(number)) throw new CoreError("episodeNumber is required", 400)
    const addon = await enabledAddon(environment, String(request.provider))
    const id = `${STREMIO_PROVIDER_PREFIX}${addon.number}`
    const key = `${id}|${mediaId}|source|${number}`
    if (request.refresh === true) dropKeptAnswer(key)
    return keptFor(environment, key, mediaId, SOURCES_KEEP_MS, async () => {
        const { media, metadata } = await animeWithEpisodes(environment.core, mediaId)
        const ids = pickIds(addon.resource, idCandidates(media, metadata, number))
        if (ids.length === 0) throw new CoreError(ADDON_UNKNOWN_ANIME, 404)
        const { videoSources, torrents } = await firstStreams(environment, addon, ids)
        return { number, videoSources, servers: videoSources.length > 0 ? [{ server: addon.name, status: "available" }] : [], torrents }
    })
}

/** An addon has no mapping: the screen asks for it when it opens, so this is an answer, not an error */
export async function stremioMapping(): Promise<{ animeId: null }> {
    return { animeId: null }
}

/** Search and setting or removing a mapping are not needed for addons (400 with the reason) */
export async function stremioNoMapping(): Promise<never> {
    throw new CoreError(ADDON_NO_MAPPING, 400)
}
