// geschrieben nach: Seanime_Jellyfin_Plan.md §5 Punkt 2 und §6 (nicht zugeordnete Serien, Zuordnen von Hand, Einstellungsseite); kein Server-Quelltext

import { and, eq } from "drizzle-orm"
import { inOrder } from "../database/database"
import { anilistMedia, mediaserverMappings, mediaserverSeries } from "../database/schema"
import { CoreError } from "../errors"
import type { ServerShow } from "./match"
import { isRecord, text, whole } from "../values"
import { allMatches, type Environment, forgetServerSource, inSeason, keptMetadata, lastTry, libraryState, type MappingRow, reading, type ServerKind, type ServerMatchRule, serverSession, serverSettingsOf, titleOf } from "./source"

/** A series of the server that is not in the library, with the uncertain match it has, if any */
interface UnassignedShow {
    serverId: string
    seriesId: string
    name: string
    year: number
    type: string
    seasons: ServerSeasonInfo[]
    suggestion: { anilistId: number, rule: ServerMatchRule, episodes: number } | null
}

/** A season of a server series with the number of its episodes */
export interface ServerSeasonInfo {
    id: string
    name: string
    index: number | null
    episodes: number
}

function seasonsOf(show: ServerShow): ServerSeasonInfo[] {
    return show.seasons.map(season => ({ id: season.id, name: season.name, index: season.index, episodes: show.episodes.filter(episode => inSeason(episode, season)).length }))
}

/** Whether rows made by hand (to a title or to none) take every regular episode of the series */
function coveredByHand(show: ServerShow, mappings: MappingRow[]): boolean {
    if (mappings.some(row => row.itemId === show.series.id)) return true
    const seasons = show.seasons.filter(season => mappings.some(row => row.itemId === season.id))
    if (seasons.length === 0) return false
    return show.episodes.filter(episode => episode.season !== 0).every(episode => seasons.some(season => inSeason(episode, season)))
}

/**
 * The server's series that are not in the library: without a match, or with an uncertain one (named as suggestion).
 * A series given by hand, to a title or to none, is not among them.
 */
export async function unassignedServerShows(environment: Environment): Promise<UnassignedShow[]> {
    const session = await serverSession(environment)
    if (!session) return []
    const state = await libraryState(environment, session)
    const assigned = new Set(state.matches.filter(match => match.certain).map(match => match.seriesId))
    return state.shows.filter(show => !assigned.has(show.series.id) && !coveredByHand(show, state.mappings)).map(show => {
        const guess = state.matches.find(match => !match.certain && match.seriesId === show.series.id)
        return {
            serverId: show.series.serverId, seriesId: show.series.id, name: show.series.name, year: show.series.year, type: show.series.type,
            seasons: seasonsOf(show),
            suggestion: guess ? { anilistId: guess.anilistId, rule: guess.rule, episodes: guess.episodes.length } : null,
        }
    })
}

/** What the anime page's dialog shows of a title: the server series it has now, how, and the hand-made rows for it */
interface ServerTitleMatch {
    anilistId: number
    serverId: string
    seriesId: string
    /** The series' name on the server */
    name: string
    year: number
    rule: ServerMatchRule
    /** false: rule S4, not shown in the library */
    certain: boolean
    /** Server episodes given to the title */
    episodes: number
    seasons: ServerSeasonInfo[]
    /** The rows made by hand that give this title episodes (`itemId`: a series or a season), with their offsets */
    mappings: { itemId: string, episodeOffset: number }[]
}

/** GET /api/v1/mediaserver/mapping/{id}: the server series a title has now, or null; asks only the kept data */
export async function serverTitleMatch(mediaId: unknown, environment: Environment): Promise<ServerTitleMatch | null> {
    const id = typeof mediaId === "string" && /^\d+$/.test(mediaId) ? Number(mediaId) : whole(mediaId)
    if (!id) throw new CoreError("The AniList id must be a whole number", 400)
    const session = await serverSession(environment)
    if (!session) return null
    const state = await libraryState(environment, session)
    let match = state.matches.find(candidate => candidate.anilistId === id)
    if (!match && !state.listed.has(id)) {
        const database = await environment.database()
        const [row] = await inOrder(database, () => database.select({ content: anilistMedia.content }).from(anilistMedia)
            .where(and(eq(anilistMedia.anilistId, id), eq(anilistMedia.kind, "ANIME"))))
        if (row && isRecord(row.content)) {
            const title = titleOf({ ...row.content, id }, (await keptMetadata(environment, [id])).get(id) ?? null, environment.now())
            match = allMatches([...state.titles, title], state.shows, state.mappings).find(candidate => candidate.anilistId === id)
        }
    }
    if (!match || match.episodes.length === 0) return null
    const found = match
    const show = state.shows.find(item => item.series.id === found.seriesId)
    return {
        anilistId: id, serverId: found.serverId, seriesId: found.seriesId, name: show?.series.name ?? "", year: show?.series.year ?? 0,
        rule: found.rule, certain: found.certain, episodes: found.episodes.length, seasons: show ? seasonsOf(show) : [],
        mappings: state.mappings.filter(row => row.mediaId === id).map(row => ({ itemId: row.itemId, episodeOffset: row.episodeOffset })),
    }
}

/** The kept series of the signed-in server with the given series or season id, read without asking the server */
async function keptShowOf(environment: Environment, serverId: string, itemId: string): Promise<ServerShow | null> {
    const database = await environment.database()
    const rows = await inOrder(database, () => database.select().from(mediaserverSeries).where(eq(mediaserverSeries.serverId, serverId)))
    return rows.map(row => row.content).find(show => show.series.id === itemId || show.seasons.some(season => season.id === itemId)) ?? null
}

/**
 * Gives a series or a season of the server to a title by hand (`mediaId` 0: to no title). The title's episode is the
 * server's number minus `episodeOffset` (-12: server episode 1 is episode 13). Fails with 400 and changes nothing when
 * the input is wrong, with 404 when the item is not among the kept series.
 */
export async function saveServerMapping(input: unknown, environment: Environment): Promise<void> {
    const body = isRecord(input) ? input : {}
    const itemId = text(body.itemId)
    if (!itemId) throw new CoreError("itemId must name a series or a season of the media server", 400)
    if (typeof body.mediaId !== "number" || !Number.isInteger(body.mediaId) || body.mediaId < 0) throw new CoreError("mediaId must be an AniList id (a whole number), or 0 for no title", 400)
    if (body.episodeOffset !== undefined && (typeof body.episodeOffset !== "number" || !Number.isInteger(body.episodeOffset))) throw new CoreError("episodeOffset must be a whole number", 400)
    const mediaId = body.mediaId
    const episodeOffset = typeof body.episodeOffset === "number" ? body.episodeOffset : 0
    const { serverId } = await serverSettingsOf(environment)
    if (!serverId) throw new CoreError("No media server is signed in", 400)
    if (!(await keptShowOf(environment, serverId, itemId))) throw new CoreError("The series or season is not among the media server's series", 404)
    const database = await environment.database()
    const changedAt = environment.now()
    await inOrder(database, () => database.insert(mediaserverMappings).values({ serverId, itemId, mediaId, episodeOffset, origin: "manual", changedAt })
        .onConflictDoUpdate({ target: [mediaserverMappings.serverId, mediaserverMappings.itemId], set: { mediaId, episodeOffset, origin: "manual", changedAt } }))
    forgetServerSource()
}

/** Takes a hand-made row back: the automatic match counts again. Fails with 404 when there is no such row */
export async function removeServerMapping(itemId: string, environment: Environment): Promise<void> {
    if (!itemId) throw new CoreError("itemId must name a series or a season of the media server", 400)
    const { serverId } = await serverSettingsOf(environment)
    const database = await environment.database()
    const which = and(eq(mediaserverMappings.serverId, serverId), eq(mediaserverMappings.itemId, itemId))
    const [row] = await inOrder(database, () => database.select({ itemId: mediaserverMappings.itemId }).from(mediaserverMappings).where(which))
    if (!row) throw new CoreError("There is no match made by hand for this series or season", 404)
    await inOrder(database, () => database.delete(mediaserverMappings).where(which))
    forgetServerSource()
}

export interface ServerOverview {
    /** Jellyfin, Emby or Silo; stays after signing out so the next sign-in starts with it */
    kind: ServerKind
    signedIn: boolean
    serverName: string
    username: string
    url: string
    sendProgress: boolean
    /** A reading of the server runs right now */
    reading: boolean
    series: number
    /** Series of the server with a certain match */
    matched: number
    /** Series without a certain match, with the uncertain suggestion if there is one */
    unmatched: { seriesId: string, name: string, year: number, seasons: ServerSeasonInfo[], suggestion: { anilistId: number, title: string } | null }[]
    /** Series that are neither matched nor in `unmatched`: rows made by hand take them, to no title; series = matched + unmatched + leftOutSeries */
    leftOutSeries: number
    /** The rows made by hand to no title (`itemId`: the series or a season, `seasonName` set for a season), by name */
    leftOut: { itemId: string, seriesId: string, name: string, year: number, seasonName: string | null, seasons: ServerSeasonInfo[] }[]
    /** When the kept series were read last, null when none are kept */
    lastReadAt: number | null
    /** Why the last reading failed ("unreachable", "rejected", "failed"), empty when it did not */
    problem: string
}

/** What the settings page shows of the media server; carries neither token nor password */
export async function serverOverview(environment: Environment): Promise<ServerOverview> {
    const settings = await serverSettingsOf(environment)
    const session = await serverSession(environment)
    const shown = { kind: settings.kind, signedIn: session !== null, serverName: settings.serverName, username: settings.username, url: settings.url, sendProgress: settings.sendProgress }
    if (!session) return { ...shown, reading: false, series: 0, matched: 0, unmatched: [], leftOutSeries: 0, leftOut: [], lastReadAt: null, problem: "" }
    // a reading this overview starts can end before it answers (S22 26.11.: "No series yet" after signing in): the
    // series it counts are then the old ones, so it still says "reading" once and the page asks again
    const triedBefore = lastTry
    const state = await libraryState(environment, session)
    const unassigned = await unassignedServerShows(environment)
    const database = await environment.database()
    const rows = await inOrder(database, () => database.select({ fetchedAt: mediaserverSeries.fetchedAt }).from(mediaserverSeries).where(eq(mediaserverSeries.serverId, session.serverId)))
    const titleOfId = (id: number) => {
        const media = state.listed.get(id)?.media
        const title = media && isRecord(media.title) ? media.title : {}
        return text(title.userPreferred) || text(title.english) || text(title.romaji) || `AniList ${id}`
    }
    const tried = lastTry?.serverId === session.serverId ? lastTry : null
    const matched = new Set(state.matches.filter(match => match.certain).map(match => match.seriesId))
    const unlisted = new Set(unassigned.map(show => show.seriesId))
    const leftOut = state.mappings.filter(row => row.mediaId === 0).flatMap(row => {
        const show = state.shows.find(item => item.series.id === row.itemId || item.seasons.some(season => season.id === row.itemId))
        if (!show) return []
        const season = show.seasons.find(item => item.id === row.itemId)
        return [{
            itemId: row.itemId, seriesId: show.series.id, name: show.series.name, year: show.series.year,
            seasonName: season ? season.name : null, seasons: seasonsOf(show),
        }]
    }).sort((a, b) => a.name.localeCompare(b.name) || (a.seasonName ?? "").localeCompare(b.seasonName ?? ""))
    return {
        ...shown,
        reading: reading !== null || lastTry !== triedBefore,
        series: state.shows.length,
        matched: matched.size,
        leftOutSeries: state.shows.filter(show => !matched.has(show.series.id) && !unlisted.has(show.series.id)).length,
        leftOut,
        unmatched: unassigned.map(show => ({
            seriesId: show.seriesId, name: show.name, year: show.year, seasons: show.seasons,
            suggestion: show.suggestion ? { anilistId: show.suggestion.anilistId, title: titleOfId(show.suggestion.anilistId) } : null,
        })),
        // a server without any series keeps no rows, but it was read
        lastReadAt: rows.length ? Math.max(...rows.map(row => row.fetchedAt)) : tried && !tried.failed ? tried.at : null,
        problem: tried?.failed ? tried.problem ?? "failed" : "",
    }
}
