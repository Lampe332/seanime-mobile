import { anilist } from "@/lib/airing/anilist-public"
import { atomWithStorage, storage } from "@/lib/storage"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import NetInfo from "@react-native-community/netinfo"
import { useFocusEffect } from "expo-router"
import { useAtom } from "jotai/react"
import React from "react"
import { groupSeries, RELATIONS_PER_REQUEST, type SeriesEdge, type SeriesEntry, type SeriesFailure, type SeriesItem, seriesLinks, seriesToAsk, settledRelations } from "./series-groups"

/*
 * The relations series groups are made of (series-groups.ts), asked of AniList publicly for up to 50 titles a request
 * (like cover-season's askRelations), one request after another. They are kept on the device for two weeks: a new sequel
 * names its prequel itself, so an older title's kept relations need not know it. A failed request ends the
 * run and leaves its titles without relations, so the lists stop waiting; they are asked again when the phone is back
 * online, or when My lists is opened or refreshed after a wait (seriesToAsk).
 */

const STORE_KEY = "sea-series-relations"
const KEEP_MS = 14 * 24 * 60 * 60 * 1000
const PAUSE_MS = 700

const RELATIONS = `query SeriesRelations($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids) {
    id relations { edges { relationType(version: 2) node { id } } } } } }`

type Kept = { l: number[], t: number }

const known = new Map<number, Kept>()
const failed = new Map<number, SeriesFailure>()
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

/** A title's relations: none after a failed request (also while it is asked again), undefined while it waits for its first answer */
const linksOf = (id: number) => known.get(id)?.l ?? (failed.has(id) ? [] : undefined)

type Answer = { Page?: { media?: { id: number, relations?: { edges?: SeriesEdge[] | null } | null }[] | null } | null }

async function ask(ids: number[]) {
    for (let start = 0; start < ids.length; start += RELATIONS_PER_REQUEST) {
        if (start > 0) await new Promise(resolve => setTimeout(resolve, PAUSE_MS))
        const batch = ids.slice(start, start + RELATIONS_PER_REQUEST)
        try {
            const data = await anilist<Answer>(RELATIONS, { ids: batch })
            const byId = new Map((data.Page?.media ?? []).map(media => [media.id, media]))
            const now = Date.now()
            for (const id of batch) {
                known.set(id, { l: seriesLinks(byId.get(id)?.relations?.edges), t: now })
                failed.delete(id)
                asking.delete(id)
            }
            save()
        }
        catch {
            // offline or too many requests: the titles after these would fail alike
            const at = Date.now()
            for (const id of ids.slice(start)) {
                failed.set(id, { at, tries: (failed.get(id)?.tries ?? 0) + 1 })
                asking.delete(id)
            }
            break
        }
    }
    // told once at the end, so a long first fill does not move the lists with every answer
    changed()
}

function askMissing(ids: readonly number[], online = false) {
    load()
    const missing = seriesToAsk(ids, { known, asking, failed }, Date.now(), online)
    if (!missing.length) return
    missing.forEach(id => asking.add(id))
    void ask(missing)
}

export type SeriesGroupsState<E extends SeriesEntry> = {
    /** Groups and single entries; all single while the setting is off or the relations load for the first time */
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
 * `listed` are the same lists before search and filters, whose titles still join the parts that are left. `updatedAt` is
 * when the lists were last loaded: a refresh asks failed titles again. For a screen, as opening it does too.
 */
export function useSeriesGroups<E extends SeriesEntry>(entries: readonly E[], listed: readonly E[] = entries, updatedAt = 0): SeriesGroupsState<E> {
    const enabled = !!useThemeSettings().groupSeriesInLists
    const ids = React.useMemo(() => [...new Set([...listed, ...entries].flatMap(entry => {
        const id = entry.media?.id
        return typeof id === "number" && id > 0 ? [id] : []
    }))], [entries, listed])

    useFocusEffect(React.useCallback(() => {
        if (enabled) askMissing(ids)
        // updatedAt: the lists were refreshed
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [enabled, ids, updatedAt]))

    React.useEffect(() => {
        if (!enabled) return
        let offline = false
        return NetInfo.addEventListener(state => {
            const was = offline
            offline = state.isConnected === false
            if (was && !offline) askMissing(ids, true)
        })
    }, [enabled, ids])

    const seen = React.useSyncExternalStore(subscribe, () => version)
    return React.useMemo(() => {
        if (enabled) load()
        const relations = enabled ? settledRelations(ids, linksOf) : null
        if (!relations) return { items: singles(entries), grouped: false, loading: enabled && ids.some(id => asking.has(id)) }
        return { items: groupSeries(entries, relations, listed), grouped: true, loading: ids.some(id => asking.has(id)) }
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
