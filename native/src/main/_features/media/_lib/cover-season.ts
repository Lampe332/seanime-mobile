import { coreAniZipMetadata } from "@/api/client/core-switch"
import React from "react"
import { anilist } from "@/lib/airing/anilist-public"
import { coverSeason, metadataSeason, relationsSeason } from "./cover-badges"

/*
 * The season of a cover card (4.6.0): the title's when it names one, else ani.zip's (metadataSeason). ani.zip's answer is
 * the one the anime page keeps in the database (fresh for a while, no TMDB request); the season is also kept here for the
 * app's run, and at most two cards ask at once, so a scrolled grid does not send a burst of requests. When ani.zip names
 * none, AniList's relations decide a first season (relationsSeason), asked for up to 50 titles in one public request.
 */
const known = new Map<number, number | null>()
const waiting: { id: number, format: string | null | undefined }[] = []
const queued = new Set<number>()
const listeners = new Set<() => void>()
const AT_ONCE = 2
let running = 0

function pump() {
    while (running < AT_ONCE && waiting.length) {
        const { id, format } = waiting.shift()!
        running++
        void coreAniZipMetadata(id)
            .then(metadata => metadataSeason(metadata, format), () => null)
            .then(season => {
                running--
                if (season === null) askRelations(id)
                else settle(id, season)
                pump()
            })
    }
}

function settle(id: number, season: number | null) {
    known.set(id, season)
    queued.delete(id)
    listeners.forEach(listener => listener())
}

const RELATIONS = `query CoverRelations($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids, type: ANIME) {
    id format relations { edges { relationType(version: 2) node { type } } } } } }`
const relationIds: number[] = []
let relationTimer: ReturnType<typeof setTimeout> | null = null

/** Collects the titles ani.zip had no season for and asks AniList once for up to 50 of them */
function askRelations(id: number) {
    relationIds.push(id)
    if (relationTimer) return
    relationTimer = setTimeout(() => {
        relationTimer = null
        const ids = relationIds.splice(0, 50)
        if (relationIds.length) askRelations(relationIds.shift()!)
        type Answer = { Page?: { media?: { id: number, format?: string | null, relations?: { edges?: Parameters<typeof relationsSeason>[1] } | null }[] } | null }
        void anilist<Answer>(RELATIONS, { ids })
            .then(data => {
                const byId = new Map((data.Page?.media ?? []).map(media => [media.id, media]))
                for (const id of ids) {
                    const media = byId.get(id)
                    settle(id, media ? relationsSeason(media.format, media.relations?.edges) : null)
                }
            }, () => ids.forEach(id => settle(id, null)))
    }, 400)
}

function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
        listeners.delete(listener)
    }
}

type SeasonMedia = { id: number, format?: string | null, title?: { english?: string | null, romaji?: string | null, userPreferred?: string | null } | null }

/** The season to show on an anime's cover, or null (manga, a title of TVmaze and films pass `enabled` false or get none) */
export function useCoverSeason(media: SeasonMedia, enabled: boolean): number | null {
    const fromTitle = enabled ? coverSeason([media.title?.english, media.title?.romaji, media.title?.userPreferred]) : null
    const ask = enabled && fromTitle === null && media.id > 0 && media.format !== "MOVIE" && media.format !== "MUSIC"
    const { id, format } = media
    React.useEffect(() => {
        if (!ask || known.has(id) || queued.has(id)) return
        queued.add(id)
        waiting.push({ id, format })
        pump()
        // a card scrolled away before its turn does not ask
        return () => {
            const at = waiting.findIndex(item => item.id === id)
            if (at < 0) return
            waiting.splice(at, 1)
            queued.delete(id)
        }
    }, [ask, id, format])
    const fromMetadata = React.useSyncExternalStore(subscribe, () => (ask ? known.get(id) ?? null : null))
    return fromTitle ?? fromMetadata
}
