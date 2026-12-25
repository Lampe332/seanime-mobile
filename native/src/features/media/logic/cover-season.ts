import React from "react"
import { AppState } from "react-native"
import { anilist } from "@/lib/airing/anilist-public"
import { localStore } from "@/lib/storage"
import { chainSeason, coverBadge, groupBadge, type BadgeMedia } from "./cover-badges"

/*
 * The top right tab of an anime's cover (4.6.0, Nick): the format, and for a series its season by the PREQUEL chain
 * (coverBadge). The cards' own data has no relations, so each anime of a chain is asked of AniList once and kept on the
 * device (KEEP_MS), so a card starts with the season it showed last; up to 50 in one public request, one request at a time and at least 1.5 s apart (AniList allows 90 a minute): a card asks
 * only for the next link it misses, and chains share their first seasons. Until a chain is known, or when AniList does
 * not answer, the title decides (else TV). A card draws again only when its own tab changes, and the copy on the device is
 * written once the answers pause (SAVE_MS) or the app leaves the screen: both ran per answer and held up scrolling.
 */
type Kept = { media: BadgeMedia, at: number }
const KEPT_KEY = "sea-cover-chain"
const KEEP_MS = 90 * 24 * 60 * 60 * 1000
let nodes: Map<number, Kept> | null = null
/** anime without an answer and until when (epoch ms) they are not asked again: a failed request RETRY_MS, unknown ones for good */
const failed = new Map<number, number>()
const wanted = new Set<number>()
const listeners = new Set<() => void>()
const AT_ONCE = 50
const GAP_MS = 1500
const SETTLE_MS = 400
const SAVE_MS = 5000
const RETRY_MS = 5 * 60 * 1000
/** the newest anime kept on the device */
const KEPT_MAX = 2000
let timer: ReturnType<typeof setTimeout> | null = null
let busy = false
let lastAt = 0
let saveTimer: ReturnType<typeof setTimeout> | null = null

const CHAIN = `query CoverChain($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids, type: ANIME) {
    id format episodes title { romaji english } relations { edges { relationType(version: 2) node { id type format } } } } } }`

/** The anime asked so far, read from the device on first use */
function known(): Map<number, Kept> {
    if (nodes) return nodes
    nodes = new Map()
    try {
        const kept = JSON.parse(localStore.getItem(KEPT_KEY) ?? "[]") as Kept[]
        for (const one of kept) if (Date.now() - one.at < KEEP_MS) nodes.set(one.media.id, one)
    } catch {
        // a broken copy is asked again
    }
    return nodes
}

/** Only what the chain reads: the prequels of all relations */
function keep(media: BadgeMedia) {
    const edges = media.relations?.edges?.filter(edge => edge?.relationType === "PREQUEL") ?? []
    // set anew, so the map stays in the order of the answers (save keeps the newest)
    known().delete(media.id)
    known().set(media.id, { media: { ...media, relations: { edges } }, at: Date.now() })
}

function save() {
    if (!saveTimer) return
    clearTimeout(saveTimer)
    saveTimer = null
    localStore.setItem(KEPT_KEY, JSON.stringify([...known().values()].slice(-KEPT_MAX)))
}

function saveSoon() {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(save, SAVE_MS)
}

// the app may be closed from the background without another word
AppState.addEventListener("change", state => {
    if (state !== "active") save()
})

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
            const media = data.Page?.media?.filter(one => !!one) ?? []
            media.forEach(keep)
            for (const id of ids) if (!known().has(id)) failed.set(id, Infinity)
            if (media.length) saveSoon()
            return media.length > 0
        }, () => {
            ids.forEach(id => failed.set(id, Date.now() + RETRY_MS))
            return false
        })
        .then(news => {
            busy = false
            lastAt = Date.now()
            if (news) listeners.forEach(listener => listener())
            schedule()
        })
}

function want(id: number) {
    if (id <= 0 || known().has(id) || Date.now() < (failed.get(id) ?? 0) || wanted.has(id)) return
    wanted.add(id)
    schedule()
}

const lookup = (id: number) => known().get(id)?.media

/** The card's own anime with its relations from the cache when the card's data has none */
function withRelations(media: BadgeMedia): BadgeMedia {
    const own = media.relations?.edges ? media : lookup(media.id) ?? media
    return { ...own, format: media.format, title: media.title ?? own.title }
}

const SERIES = new Set(["TV", "TV_SHORT", "ONA"])

/** One cover's tab as a store: `read` gives its text, `subscribe` asks for the links its chain misses and follows the answers */
export function coverSource(media: BadgeMedia, enabled: boolean, group?: readonly BadgeMedia[]) {
    const selves = () => (group?.length ? group : [media]).map(withRelations)
    const ask = () => {
        for (const self of selves()) {
            const missing = SERIES.has(self.format ?? "") ? chainSeason(self, lookup).missing : null
            if (missing !== null) want(missing)
        }
    }
    return {
        read: (): string | null => {
            if (!enabled) return null
            return group?.length ? groupBadge(selves(), lookup) : coverBadge(selves()[0]!, lookup)
        },
        subscribe: (changed: () => void) => {
            if (!enabled) return () => undefined
            const listener = () => {
                ask()
                changed()
            }
            ask()
            listeners.add(listener)
            return () => {
                listeners.delete(listener)
            }
        },
    }
}

/**
 * The tab to show on an anime's cover ("S3", "MOV", ...), or null (manga and TVmaze titles pass `enabled` false). A series
 * group (My lists) passes its parts: the tab then spans their seasons ("S1-3", groupBadge).
 */
export function useCoverBadge(media: BadgeMedia, enabled: boolean, group?: readonly BadgeMedia[]): string | null {
    const source = React.useMemo(() => coverSource(media, enabled, group), [media, enabled, group])
    return React.useSyncExternalStore(source.subscribe, source.read)
}
