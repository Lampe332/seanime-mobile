import React from "react"
import { anilist } from "@/lib/airing/anilist-public"
import { chainSeason, coverBadge, groupBadge, type BadgeMedia } from "./cover-badges"

/*
 * The top right tab of an anime's cover (4.6.0, Nick): the format, and for a series its season by the PREQUEL chain
 * (coverBadge). The cards' own data has no relations, so each anime of a chain is asked of AniList once per app run, up
 * to 50 in one public request, one request at a time and at least 1.5 s apart (AniList allows 90 a minute): a card asks
 * only for the next link it misses, and chains share their first seasons. Until a chain is known, or when AniList does
 * not answer, the title decides (else S1).
 */
const nodes = new Map<number, BadgeMedia>()
const failed = new Set<number>()
const wanted = new Set<number>()
const listeners = new Set<() => void>()
const AT_ONCE = 50
const GAP_MS = 1500
const SETTLE_MS = 400
let timer: ReturnType<typeof setTimeout> | null = null
let busy = false
let lastAt = 0
let version = 0

const CHAIN = `query CoverChain($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids, type: ANIME) {
    id format episodes title { romaji english } relations { edges { relationType(version: 2) node { id type format } } } } } }`

type Answer = { Page?: { media?: (BadgeMedia | null)[] | null } | null }

function schedule() {
    if (timer || busy || !wanted.size) return
    timer = setTimeout(ask, Math.max(SETTLE_MS, lastAt + GAP_MS - Date.now()))
}

function ask() {
    timer = null
    const ids = [...wanted].slice(0, AT_ONCE)
    ids.forEach(id => wanted.delete(id))
    if (!ids.length) return
    busy = true
    lastAt = Date.now()
    void anilist<Answer>(CHAIN, { ids })
        .then(data => {
            for (const media of data.Page?.media ?? []) if (media) nodes.set(media.id, media)
            for (const id of ids) if (!nodes.has(id)) failed.add(id)
        }, () => ids.forEach(id => failed.add(id)))
        .finally(() => {
            busy = false
            lastAt = Date.now()
            version++
            listeners.forEach(listener => listener())
            schedule()
        })
}

function want(id: number) {
    if (id <= 0 || nodes.has(id) || failed.has(id) || wanted.has(id)) return
    wanted.add(id)
    schedule()
}

const lookup = (id: number) => nodes.get(id)
const getVersion = () => version

function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
        listeners.delete(listener)
    }
}

/** The card's own anime with its relations from the cache when the card's data has none */
function withRelations(media: BadgeMedia): BadgeMedia {
    const known = media.relations?.edges ? media : nodes.get(media.id) ?? media
    return { ...known, format: media.format, title: media.title ?? known.title }
}

const SERIES = new Set(["TV", "TV_SHORT", "ONA"])

/**
 * The tab to show on an anime's cover ("S3", "MOV", ...), or null (manga and TVmaze titles pass `enabled` false). A series
 * group (My lists) passes its parts: the tab then spans their seasons ("S1-3", groupBadge).
 */
export function useCoverBadge(media: BadgeMedia, enabled: boolean, group?: readonly BadgeMedia[]): string | null {
    // a new link of a chain re-renders the cards (the cache's version)
    React.useSyncExternalStore(subscribe, getVersion)
    const selves = (group?.length ? group : [media]).map(withRelations)
    const missing = enabled
        ? selves.flatMap(self => SERIES.has(self.format ?? "") ? [chainSeason(self, lookup).missing] : []).filter(id => id !== null).join(",")
        : ""
    React.useEffect(() => {
        if (missing) missing.split(",").forEach(id => want(Number(id)))
    }, [missing])
    if (!enabled) return null
    return group?.length ? groupBadge(selves, lookup) : coverBadge(selves[0]!, lookup)
}
