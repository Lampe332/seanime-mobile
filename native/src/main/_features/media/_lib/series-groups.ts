/*
 * Series groups for My Lists (4.6.0, setting groupSeriesInLists, off by default): the seasons, films and OVAs of one
 * series in the user's lists shown as one entry. Pure functions; useSeriesGroups (use-series-groups.ts) loads the relations.
 *
 * Which parts belong together:
 * - Only AniList relations SEQUEL, PREQUEL, PARENT and SIDE_STORY join two titles (SERIES_LINKS); a spin-off, an
 *   alternative version, a character appearance or "other" keeps its own entry.
 * - Only entries in the user's lists are joined, and only by an edge between two of them. A chain of listed entries
 *   joins transitively (S1-S2-S3 is one group), and an edge counts when either side names it (S3's PREQUEL S2 is enough).
 * - A title that is not in the lists does not bridge: with S2 missing, S1 and S3 form one group only when AniList relates
 *   them directly (rarely the case), otherwise each stays on its own.
 *
 * The group stands once, under the most active status of its parts (STATUS_RANK); it is named and covered by its head,
 * the earliest TV part by start date, else the earliest part.
 */

/** The relations that join two parts of one series */
export const SERIES_LINKS: ReadonlySet<string> = new Set(["SEQUEL", "PREQUEL", "PARENT", "SIDE_STORY"])

/** The statuses from most to least active: a group stands under the first one any of its parts has */
export const STATUS_RANK = ["CURRENT", "REPEATING", "PAUSED", "PLANNING", "COMPLETED", "DROPPED"] as const

type FuzzyDate = { year?: number | null, month?: number | null, day?: number | null } | null | undefined

/** The fields of a list entry the grouping reads (anime and manga list entries fit) */
export type SeriesEntry = {
    status?: string | null
    score?: number | null
    progress?: number | null
    media?: {
        id: number
        format?: string | null
        status?: string | null
        episodes?: number | null
        chapters?: number | null
        startDate?: FuzzyDate
        nextAiringEpisode?: { episode: number } | null
    } | null
}

/** An AniList relation edge as `relations { edges { relationType(version: 2) node { id } } }` answers it */
export type SeriesEdge = { relationType?: string | null, node?: { id?: number | null } | null } | null | undefined

/** Per media id, the ids it is joined to (already filtered with seriesLinks) */
export type SeriesRelations = ReadonlyMap<number, readonly number[]>

export type SeriesGroup<E extends SeriesEntry> = {
    kind: "group"
    /** Stable key for lists: "series-" and the head's media id */
    key: string
    /** The part that names and covers the group */
    head: E
    /** All parts, by start date (unknown dates last) */
    parts: E[]
    /** The most active status of the parts: the list the group stands in */
    status: string
}

export type SeriesSingle<E extends SeriesEntry> = { kind: "single", key: string, entry: E, status: string }

export type SeriesItem<E extends SeriesEntry> = SeriesGroup<E> | SeriesSingle<E>

/** The ids an anime's relation edges join it to as parts of one series */
export function seriesLinks(edges: readonly SeriesEdge[] | null | undefined): number[] {
    const ids = new Set<number>()
    for (const edge of edges ?? []) {
        const id = edge?.node?.id
        if (edge?.relationType && SERIES_LINKS.has(edge.relationType) && typeof id === "number" && id > 0) ids.add(id)
    }
    return [...ids]
}

/** Lower is more active; an unknown status ranks after DROPPED */
export function statusRank(status: string | null | undefined): number {
    const at = STATUS_RANK.indexOf(status as typeof STATUS_RANK[number])
    return at < 0 ? STATUS_RANK.length : at
}

function dateKey(date: FuzzyDate): number {
    if (!date?.year) return Number.POSITIVE_INFINITY
    return date.year * 10000 + (date.month ?? 12) * 100 + (date.day ?? 31)
}

/** Parts by start date, unknown dates last, then by media id */
export function byStartDate<E extends SeriesEntry>(a: E, b: E): number {
    const da = dateKey(a.media?.startDate), db = dateKey(b.media?.startDate)
    if (da !== db) return da < db ? -1 : 1
    return (a.media?.id ?? 0) - (b.media?.id ?? 0)
}

/** The part that names a group: the first TV part by start date, else the first part (parts must be sorted) */
export function seriesHead<E extends SeriesEntry>(parts: readonly E[]): E {
    return parts.find(part => part.media?.format === "TV") ?? parts[0]
}

/**
 * The entries with the parts of each series joined into one group. Entries without a media id or without a listed
 * relative stay single. Each item stands where the first entry of its status stood in `entries`, so a list sorted
 * before keeps its order; a group's other parts leave their places.
 */
export function groupSeries<E extends SeriesEntry>(entries: readonly E[], relations: SeriesRelations): SeriesItem<E>[] {
    const index = new Map<number, number>()
    entries.forEach((entry, at) => {
        const id = entry.media?.id
        if (typeof id === "number" && !index.has(id)) index.set(id, at)
    })

    const parent = entries.map((_, at) => at)
    const root = (at: number): number => {
        while (parent[at] !== at) at = parent[at] = parent[parent[at]]
        return at
    }
    for (const [id, at] of index) {
        for (const other of relations.get(id) ?? []) {
            const to = index.get(other)
            if (to === undefined) continue
            const a = root(at), b = root(to)
            if (a !== b) parent[Math.max(a, b)] = Math.min(a, b)
        }
    }

    const members = new Map<number, number[]>()
    entries.forEach((entry, at) => {
        const id = entry.media?.id
        // a second entry of the same title (another list) is not a part of its own
        if (typeof id === "number" && index.get(id) !== at) return
        const r = root(at)
        members.set(r, [...members.get(r) ?? [], at])
    })

    const items: { at: number, item: SeriesItem<E> }[] = []
    for (const ats of members.values()) {
        if (ats.length === 1) {
            const entry = entries[ats[0]]
            items.push({ at: ats[0], item: { kind: "single", key: `entry-${entry.media?.id ?? ats[0]}`, entry, status: entry.status ?? "" } })
            continue
        }
        const parts = ats.map(at => entries[at]).sort(byStartDate)
        const status = parts.map(part => part.status ?? "").sort((a, b) => statusRank(a) - statusRank(b))[0]
        const head = seriesHead(parts)
        const at = ats.find(at => (entries[at].status ?? "") === status) ?? ats[0]
        items.push({ at, item: { kind: "group", key: `series-${head.media?.id}`, head, parts, status } })
    }
    return items.sort((a, b) => a.at - b.at).map(({ item }) => item)
}

/**
 * The mean of the user's own scores of the parts that count (score above 0, not in `excludedIds`), or null when none
 * does. The scale is the entries' (POINT_100 in this app's lists).
 */
export function groupAverage(parts: readonly SeriesEntry[], excludedIds: ReadonlySet<number> | readonly number[] = []): number | null {
    const excluded = excludedIds instanceof Set ? excludedIds : new Set(excludedIds as readonly number[])
    const scores = parts.flatMap(part => {
        const id = part.media?.id
        if (typeof id === "number" && excluded.has(id)) return []
        return typeof part.score === "number" && part.score > 0 ? [part.score] : []
    })
    return scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null
}

export type SeriesProgress = {
    /** Episodes (chapters) seen over all parts */
    watched: number
    /** Episodes out so far: a releasing part counts up to its next episode, a part without a count counts what was seen */
    released: number
    /** All episodes of all parts, or null while a part's count is unknown */
    total: number | null
}

/** The progress of a group: sums over its parts */
export function groupProgress(parts: readonly SeriesEntry[]): SeriesProgress {
    let watched = 0, released = 0
    let total: number | null = 0
    for (const part of parts) {
        const seen = Math.max(0, part.progress ?? 0)
        const count = part.media?.episodes ?? part.media?.chapters ?? null
        const next = part.media?.nextAiringEpisode?.episode
        watched += seen
        const out = typeof next === "number" && next > 0 ? next - 1 : count ?? seen
        released += Math.max(out, seen)
        total = total === null || count === null || count <= 0 ? null : total + count
    }
    return { watched, released, total }
}
