import { coreAniZipMetadata } from "@/api/client/core-switch"
import React from "react"
import { coverSeason, metadataSeason } from "./cover-badges"

/*
 * The season of a cover card (4.6.0): the title's when it names one, else ani.zip's (metadataSeason). ani.zip's answer is
 * the one the anime page keeps in the database (fresh for a while, no TMDB request); the season is also kept here for the
 * app's run, and at most two cards ask at once, so a scrolled grid does not send a burst of requests.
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
                known.set(id, season)
                queued.delete(id)
                running--
                listeners.forEach(listener => listener())
                pump()
            })
    }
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
