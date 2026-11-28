// geschrieben nach: öffentliche Doku des Stremio-Addon-SDK (https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/requests/defineStreamHandler.md), dem Plan Seanime_Stremio_Streams_Plan.md §4 und den Antwortformen von streams/onlinestream.ts (episodeList, episodeSource); kein Addon-Quelltext

import { CoreError } from "../errors"
import { animeWithEpisodes } from "../library/library"
import { type StreamEnvironment, SOURCES_KEEP_MS, dropKeptAnswer, keptFor, listedEpisode } from "../streams/onlinestream"
import { isTvmazeId } from "../tvmaze/tvmaze"
import { ADDON_NOT_FOUND, STREMIO_PROVIDER_PREFIX, type StoredAddon, storedAddon } from "./addons"
import { fetchStreams, isRecord } from "./client"
import { idCandidates, pickId } from "./ids"
import { sourcesOfStreams } from "./streams"

/*
 * A stream addon used as an online streaming provider (`stremio-addon:<n>`). It needs no search and no mapping: the
 * addon finds the anime by its ids (ids.ts). The episodes are the app's own main episodes.
 */

export const ADDON_UNKNOWN_ANIME = "This addon does not know this anime"
export const ADDON_NO_STREAMS = "The addon found no streams for this episode"
export const ADDON_NO_MAPPING = "Not needed for addons: they find the anime by its ID"
export const ADDON_NOT_SUPPORTED = "Stream addons do not support this title"

type Json = Record<string, unknown>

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
        const picked = pickId(addon.resource, idCandidates(media, metadata, number))
        if (!picked) throw new CoreError(ADDON_UNKNOWN_ANIME, 404)
        const { videoSources, torrents } = sourcesOfStreams(await fetchStreams(environment.core.fetch, addon.url, picked.type, picked.id), addon.name)
        if (videoSources.length === 0 && torrents.length === 0) throw new CoreError(ADDON_NO_STREAMS, 404)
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
