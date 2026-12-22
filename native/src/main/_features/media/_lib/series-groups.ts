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
 * A group holds only parts of one list status (4.6.1): with S1 and S2 completed and S3 planned, S1 and S2 share a card
 * under Completed and S3 stands alone under Planning. Parts are joined over all statuses first and split by status after,
 * so S1 and S3 stay one group when S2 was dropped. A group is named and covered by its head, the earliest TV part by
 * start date, else the earliest part.
 */

/** The relations that join two parts of one series */
export const SERIES_LINKS: ReadonlySet<string> = new Set(["SEQUEL", "PREQUEL", "PARENT", "SIDE_STORY"])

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
    /** Stable key for lists: "series-" and the head's media id (a title is a part of one group only) */
    key: string
    /** The part that names and covers the group */
    head: E
    /** All parts, by start date (unknown dates last) */
    parts: E[]
    /** The status all parts share: the list the group stands in */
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
 * The entries with the parts of each series that share a status joined into one group. `listed` are all entries of the
 * user's lists, also those a search or filter leaves out of `entries`: they join parts without being one. Entries without
 * a media id or without a listed relative of their status stay single. Each item stands where the first of its parts
 * stood in `entries`, so a list sorted before keeps its order; a group's other parts leave their places.
 */
export function groupSeries<E extends SeriesEntry>(entries: readonly E[], relations: SeriesRelations, listed: readonly SeriesEntry[] = entries): SeriesItem<E>[] {
    const parent = new Map<number, number>()
    for (const entry of [...listed, ...entries]) {
        if (typeof entry.media?.id === "number") parent.set(entry.media.id, entry.media.id)
    }
    const root = (id: number): number => {
        while (parent.get(id) !== id) id = parent.get(id)!
        return id
    }
    for (const id of parent.keys()) {
        for (const other of relations.get(id) ?? []) {
            if (parent.has(other)) parent.set(root(other), root(id))
        }
    }

    // a Map keeps the order its keys came in: each group stands at its first part
    const members = new Map<string, E[]>()
    const seen = new Set<number>()
    entries.forEach((entry, at) => {
        const id = entry.media?.id
        if (typeof id !== "number") {
            members.set(`entry-${at}`, [entry])
            return
        }
        // a second entry of the same title (another list) is not a part of its own
        if (seen.has(id)) return
        seen.add(id)
        const key = `${root(id)}-${entry.status ?? ""}`
        const parts = members.get(key)
        if (parts) parts.push(entry)
        else members.set(key, [entry])
    })

    return [...members].map(([key, parts]): SeriesItem<E> => {
        const status = parts[0].status ?? ""
        if (parts.length === 1) {
            const id = parts[0].media?.id
            return { kind: "single", key: typeof id === "number" ? `entry-${id}` : key, entry: parts[0], status }
        }
        parts.sort(byStartDate)
        const head = seriesHead(parts)
        return { kind: "group", key: `series-${head.media?.id}`, head, parts, status }
    })
}

/** Titles one AniList request asks the relations of */
export const RELATIONS_PER_REQUEST = 50

/**
 * The relations of the titles that are answered; `linksOf` is undefined while a title still waits for its answer. A
 * waiting title joins nothing yet, so the groups around it stay. Null while more titles wait than one request asks (the
 * first fill): grouping then would move the lists with every answer.
 */
export function settledRelations(ids: readonly number[], linksOf: (id: number) => readonly number[] | undefined): SeriesRelations | null {
    const settled = new Map<number, readonly number[]>()
    for (const id of ids) {
        const links = linksOf(id)
        if (links) settled.set(id, links)
    }
    if (ids.length - settled.size > RELATIONS_PER_REQUEST) return null
    return new Map([...settled].map(([id, links]) => [id, links.filter(other => settled.has(other))]))
}

/** A title whose relations could not be loaded: when it was last tried and how often */
export type SeriesFailure = { at: number, tries: number }

const RETRY_FIRST_MS = 30 * 1000
const RETRY_MAX_MS = 30 * 60 * 1000

/**
 * The titles to ask AniList about now: new ones, and failed ones after a wait that doubles with each try (30 s up to half
 * an hour); `online` (the phone just got its connection back) skips the wait.
 */
export function seriesToAsk(ids: readonly number[], state: {
    known: { has: (id: number) => boolean }, asking: { has: (id: number) => boolean }, failed: ReadonlyMap<number, SeriesFailure>
}, now: number, online = false): number[] {
    return ids.filter(id => {
        if (state.known.has(id) || state.asking.has(id)) return false
        const failure = state.failed.get(id)
        return !failure || online || now - failure.at >= Math.min(RETRY_FIRST_MS * 2 ** (failure.tries - 1), RETRY_MAX_MS)
    })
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
