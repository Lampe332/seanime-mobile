import { anilist } from "@/lib/airing/anilist-public"
import { atomWithStorage, storage } from "@/lib/storage"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useAtom } from "jotai/react"
import React from "react"
import { groupSeries, type SeriesEdge, type SeriesEntry, type SeriesItem, seriesLinks } from "./series-groups"

/*
 * The relations series groups are made of (series-groups.ts), asked of AniList publicly for up to 50 titles a request
 * (like cover-season's askRelations), one request after another. They are kept on the device for two weeks: a new sequel
 * names its prequel itself, so an older title's kept relations need not know it. A failed request leaves its titles
 * without relations for this run of the app, so the lists stop waiting; the next run asks again.
 */

const STORE_KEY = "sea-series-relations"
const KEEP_MS = 14 * 24 * 60 * 60 * 1000
const PER_REQUEST = 50
const PAUSE_MS = 700

const RELATIONS = `query SeriesRelations($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids) {
    id relations { edges { relationType(version: 2) node { id } } } } } }`

type Kept = { l: number[], t: number }

const known = new Map<number, Kept>()
const failed = new Set<number>()
const asking = new Set<number>()
const listeners = new Set<() => void>()
let version = 0
let loaded = false

function load() {
    if (loaded) return
    loaded = true
    try {
        const raw = storage.getString(STORE_KEY)
        const kept = raw ? JSON.parse(raw) as Record<string, Kept> : {}
        const now = Date.now()
        for (const [id, value] of Object.entries(kept)) {
            if (Array.isArray(value?.l) && typeof value.t === "number" && now - value.t < KEEP_MS) known.set(Number(id), value)
        }
    }
    catch {
        // an unreadable store is asked again
    }
}

function save() {
    try {
        storage.set(STORE_KEY, JSON.stringify(Object.fromEntries(known)))
    }
    catch {
        // not kept: asked again next run
    }
}

function changed() {
    version++
    listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
        listeners.delete(listener)
    }
}

const isSettled = (id: number) => known.has(id) || failed.has(id)

type Answer = { Page?: { media?: { id: number, relations?: { edges?: SeriesEdge[] | null } | null }[] | null } | null }

async function ask(ids: number[]) {
    for (let start = 0; start < ids.length; start += PER_REQUEST) {
        if (start > 0) await new Promise(resolve => setTimeout(resolve, PAUSE_MS))
        const batch = ids.slice(start, start + PER_REQUEST)
        try {
            const data = await anilist<Answer>(RELATIONS, { ids: batch })
            const byId = new Map((data.Page?.media ?? []).map(media => [media.id, media]))
            const now = Date.now()
            for (const id of batch) known.set(id, { l: seriesLinks(byId.get(id)?.relations?.edges), t: now })
            save()
        }
        catch {
            batch.forEach(id => failed.add(id))
        }
        batch.forEach(id => asking.delete(id))
        changed()
    }
}

/** The kept relations as groupSeries takes them */
function relationsOf(ids: readonly number[]): Map<number, readonly number[]> {
    return new Map(ids.map(id => [id, known.get(id)?.l ?? []]))
}

export type SeriesGroupsState<E extends SeriesEntry> = {
    /** Groups and single entries; all single while the setting is off or relations are still loading */
    items: SeriesItem<E>[]
    /** True once the items are grouped */
    grouped: boolean
    /** True while relations of listed titles are being asked */
    loading: boolean
}

function singles<E extends SeriesEntry>(entries: readonly E[]): SeriesItem<E>[] {
    return entries.map((entry, at) => ({ kind: "single", key: `entry-${entry.media?.id ?? at}`, entry, status: entry.status ?? "" }))
}

/**
 * My Lists' entries with the parts of each series grouped (setting groupSeriesInLists). Pass all entries of all status
 * lists of one type (not the custom lists) and filter `items` by `status` for a tab: a group holds parts of one status.
 * `listed` are the same lists before search and filters, whose titles still join the parts that are left.
 */
export function useSeriesGroups<E extends SeriesEntry>(entries: readonly E[], listed: readonly E[] = entries): SeriesGroupsState<E> {
    const enabled = !!useThemeSettings().groupSeriesInLists
    const ids = React.useMemo(() => [...new Set([...listed, ...entries].flatMap(entry => {
        const id = entry.media?.id
        return typeof id === "number" && id > 0 ? [id] : []
    }))], [entries, listed])

    React.useEffect(() => {
        if (!enabled) return
        load()
        const missing = ids.filter(id => !isSettled(id) && !asking.has(id))
        if (!missing.length) return
        missing.forEach(id => asking.add(id))
        void ask(missing)
    }, [enabled, ids])

    const seen = React.useSyncExternalStore(subscribe, () => version)
    return React.useMemo(() => {
        if (enabled) load()
        const ready = enabled && ids.every(isSettled)
        if (!ready) return { items: singles(entries), grouped: false, loading: enabled && ids.some(id => asking.has(id)) }
        return { items: groupSeries(entries, relationsOf(ids), listed), grouped: true, loading: false }
        // seen: the store changed
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [enabled, entries, listed, ids, seen])
}

/** Per media id, the parts the user took out of their group's average; kept on the device only, never sent to AniList */
const excludedAtom = atomWithStorage<Record<string, true>>("sea-series-average-excluded", {})

/** Which parts count toward a group's average, and a switch per part */
export function useSeriesAverageExclusions(): { excluded: ReadonlySet<number>, setCounts: (mediaId: number, counts: boolean) => void } {
    const [stored, setStored] = useAtom(excludedAtom)
    const excluded = React.useMemo(() => new Set(Object.keys(stored).map(Number)), [stored])
    const setCounts = React.useCallback((mediaId: number, counts: boolean) => {
        setStored(previous => {
            const next = { ...previous }
            if (counts) delete next[String(mediaId)]
            else next[String(mediaId)] = true
            return next
        })
    }, [setStored])
    return { excluded, setCounts }
}
