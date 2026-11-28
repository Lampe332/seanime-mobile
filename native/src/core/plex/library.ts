// geschrieben nach: Seanime_Medienserver_Metadaten_Plan.md §3 Plex "Bibliothek" (Sektionen, Serien seitenweise, Staffeln, Folgen, Guid-Umsetzung) und Plex Media Server API https://developer.plex.tv/pms/

import type { HttpFetch } from "../anilist/client"
import type { JellyfinEpisode, JellyfinMediaSource, JellyfinSeason, JellyfinSeries, JellyfinStream } from "../jellyfin/client"
import type { ServerShow } from "../jellyfin/match"
import { REQUESTS_AT_ONCE, atMost } from "../jellyfin/server"
import type { MediaServerEnvironment, ServerSession } from "../mediaserver/server"
import { askPlex, containerOf, count, plexUrl, records, text } from "./client"

/*
 * A Plex server's library in the shared form of match.ts `ServerShow`, so that matching, mapping by hand and the
 * kept series stay the same: `id` = `ratingKey`, seasons from `/children`, episodes from `/allLeaves`, media sources
 * from `Media[].Part[]`, provider ids from `Guid[]` (and the old HAMA agent's `guid`). Plex has no AniList id.
 */

type Json = Record<string, unknown>

export const PLEX_PAGE = 200
/** Plex `streamType` → the stream type Jellyfin names */
const STREAM_TYPES: Record<number, string> = { 1: "Video", 2: "Audio", 3: "Subtitle" }
const TEXT_SUBTITLES = new Set(["srt", "subrip", "ass", "ssa", "vtt", "webvtt", "mov_text", "smi", "txt"])
const GUID_KEYS: Record<string, string> = { tvdb: "Tvdb", tmdb: "Tmdb", imdb: "Imdb", anidb: "AniDB" }

export interface PlexSection {
    key: string
    type: "show" | "movie"
    title: string
}

/**
 * Provider ids from `Guid[] {id}` (`tvdb://…`, `tmdb://…`, `imdb://…`) and a show's or movie's own `guid` of an old agent
 * (`com.plexapp.agents.hama://anidb-123?lang=en`, `…hama://tvdb-456/1/2`, `com.plexapp.agents.thetvdb://456`)
 */
export function providerIdsOfGuids(raw: Json): Record<string, string> {
    const ids: Record<string, string> = {}
    const put = (key: string | undefined, value: string) => {
        if (key && value && !ids[key]) ids[key] = value
    }
    for (const guid of records(raw.Guid)) {
        const found = /^([a-z]+):\/\/([^/?#]+)/i.exec(text(guid.id))
        if (found) put(GUID_KEYS[found[1].toLowerCase()], found[2])
    }
    // an old agent's season and episode guids carry the series' number, not their own
    const own = raw.type === "show" || raw.type === "movie" ? text(raw.guid) : ""
    const hama = /^com\.plexapp\.agents\.hama:\/\/([a-z]+)\d?-([^/?#]+)/i.exec(own)
    if (hama) put(GUID_KEYS[hama[1].toLowerCase()], hama[2])
    const agent = /^com\.plexapp\.agents\.(thetvdb|themoviedb|imdb):\/\/([^/?#]+)/i.exec(own)
    if (agent) put({ thetvdb: "Tvdb", themoviedb: "Tmdb", imdb: "Imdb" }[agent[1].toLowerCase()], agent[2])
    return ids
}

function streamOf(raw: Json): JellyfinStream {
    const codec = text(raw.codec).toLowerCase()
    const type = STREAM_TYPES[count(raw.streamType) ?? 0] ?? ""
    return {
        index: count(raw.index) ?? count(raw.id) ?? 0,
        type,
        codec,
        language: text(raw.languageTag) || text(raw.languageCode) || text(raw.language),
        title: text(raw.extendedDisplayTitle) || text(raw.displayTitle) || text(raw.title),
        isExternal: type === "Subtitle" && text(raw.key) !== "",
        isText: type === "Subtitle" && TEXT_SUBTITLES.has(codec),
        isDefault: raw.default === true || raw.default === 1,
    }
}

/** Every `Part` of every `Media` as one media source (id = Part id) */
export function mediaSourcesOf(raw: Json): JellyfinMediaSource[] {
    return records(raw.Media).flatMap(media => records(media.Part).map(part => ({
        id: text(part.id),
        container: (text(part.container) || text(media.container)).toLowerCase(),
        streams: records(part.Stream).map(streamOf),
    }))).filter(source => source.id)
}

export function plexSeriesOf(serverId: string, raw: Json): JellyfinSeries {
    const location = records(raw.Location)[0]
    return {
        serverId,
        id: text(raw.ratingKey),
        type: text(raw.type) === "movie" ? "Movie" : "Series",
        name: text(raw.title),
        year: count(raw.year) ?? 0,
        providerIds: providerIdsOfGuids(raw),
        path: location ? text(location.path) : "",
    }
}

export function plexSeasonOf(raw: Json): JellyfinSeason {
    return {
        id: text(raw.ratingKey),
        seriesId: text(raw.parentRatingKey),
        index: count(raw.index),
        name: text(raw.title),
        year: count(raw.year) ?? count(raw.parentYear) ?? 0,
        providerIds: providerIdsOfGuids(raw),
    }
}

export function plexEpisodeOf(raw: Json): JellyfinEpisode {
    return {
        id: text(raw.ratingKey),
        seriesId: text(raw.grandparentRatingKey),
        seasonId: text(raw.parentRatingKey),
        season: count(raw.parentIndex),
        index: count(raw.index),
        name: text(raw.title),
        providerIds: providerIdsOfGuids(raw),
        mediaSources: mediaSourcesOf(raw),
    }
}

const ask = (fetch: HttpFetch, session: ServerSession, path: string, query?: Record<string, string | number | boolean | undefined>, headers?: Record<string, string>) =>
    askPlex(fetch, plexUrl(session.url, path, query), session.identity, { token: session.token, headers })

/** The library's show and movie sections (GET /library/sections) */
export async function listSections(fetch: HttpFetch, session: ServerSession): Promise<PlexSection[]> {
    return records(containerOf(await ask(fetch, session, "/library/sections")).Directory)
        .filter(directory => text(directory.key) && (directory.type === "show" || directory.type === "movie"))
        .map(directory => ({ key: text(directory.key), type: directory.type as PlexSection["type"], title: text(directory.title) }))
}

/**
 * One page of a section's series or movies (GET /library/sections/{key}/all, type 2 = show, 1 = movie); a movie's
 * own files come along in `movieSources` by its id
 */
export async function listSectionItems(
    fetch: HttpFetch, session: ServerSession, section: PlexSection, start = 0, size = PLEX_PAGE,
): Promise<{ items: JellyfinSeries[], total: number, movieSources: Map<string, JellyfinMediaSource[]> }> {
    const raw = await ask(fetch, session, `/library/sections/${encodeURIComponent(section.key)}/all`, { type: section.type === "show" ? 2 : 1, includeGuids: 1 }, {
        "X-Plex-Container-Start": String(start),
        "X-Plex-Container-Size": String(size),
    })
    const container = containerOf(raw)
    const page = records(container.Metadata)
    const items = page.map(item => plexSeriesOf(session.serverId, item))
    const movieSources = new Map<string, JellyfinMediaSource[]>()
    page.forEach((item, at) => {
        if (items[at].type === "Movie") movieSources.set(items[at].id, mediaSourcesOf(item))
    })
    return { items, total: count(container.totalSize) ?? start + items.length, movieSources }
}

/** The seasons of a series (GET /library/metadata/{ratingKey}/children) */
export async function listPlexSeasons(fetch: HttpFetch, session: ServerSession, ratingKey: string): Promise<JellyfinSeason[]> {
    const raw = await ask(fetch, session, `/library/metadata/${encodeURIComponent(ratingKey)}/children`, { includeGuids: 1 })
    return records(containerOf(raw).Metadata).filter(item => text(item.type) === "season").map(plexSeasonOf)
}

/** Every episode of a series (GET /library/metadata/{ratingKey}/allLeaves) */
export async function listPlexEpisodes(fetch: HttpFetch, session: ServerSession, ratingKey: string): Promise<JellyfinEpisode[]> {
    const raw = await ask(fetch, session, `/library/metadata/${encodeURIComponent(ratingKey)}/allLeaves`, { includeGuids: 1 })
    return records(containerOf(raw).Metadata).filter(item => text(item.type) === "episode").map(plexEpisodeOf)
}

/** A movie as a series of one season with one episode (its own file), so that the rules for series fit it */
function movieShow(series: JellyfinSeries, mediaSources: JellyfinMediaSource[]): ServerShow {
    return { series, seasons: [], episodes: [{ id: series.id, seriesId: series.id, seasonId: "", season: 1, index: 1, name: series.name, providerIds: {}, mediaSources }] }
}

/** Every series and movie of the server's sections with seasons and episodes, in the server's order */
export async function listPlexShows(session: ServerSession, environment: MediaServerEnvironment): Promise<ServerShow[]> {
    const all: JellyfinSeries[] = []
    const movieSources = new Map<string, JellyfinMediaSource[]>()
    for (const section of await listSections(environment.fetch, session)) {
        for (let start = 0; ; start += PLEX_PAGE) {
            const page = await listSectionItems(environment.fetch, session, section, start, PLEX_PAGE)
            all.push(...page.items)
            for (const [id, sources] of page.movieSources) movieSources.set(id, sources)
            if (page.items.length === 0 || start + page.items.length >= page.total) break
            await environment.pause("mediaserver series")
        }
    }
    const series = all.filter(item => item.id)
    const read = new Map<string, ServerShow>()
    await atMost(REQUESTS_AT_ONCE, series.filter(item => item.type !== "Movie"), async item => {
        await environment.pause("mediaserver series")
        const seasons = await listPlexSeasons(environment.fetch, session, item.id)
        const episodes = await listPlexEpisodes(environment.fetch, session, item.id)
        read.set(item.id, { series: item, seasons, episodes })
    })
    return series.map(item => (item.type === "Movie" ? movieShow(item, movieSources.get(item.id) ?? []) : read.get(item.id) as ServerShow))
}
