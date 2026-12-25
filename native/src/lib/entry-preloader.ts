import { buildSeaQuery } from "@/api/client/requests"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { Nullish } from "@/api/generated/types"
import type { QueryClient } from "@tanstack/react-query"

/*
 * Loads an entry page's main data before the page opens. Only the main data, so the page's frame stands before its
 * details. Dense grids can ask for many entries at once, hence the budget: a stock of requests that refills slowly and
 * a short queue.
 */

type EntryType = "anime" | "manga"
type Entry = { type: EntryType; id: string }

const FRESH_MS = 10_000
const KEPT_MS = 90_000
const STOCK = 10
const REFILL_MS = 6_000
const QUEUE_LIMIT = 24
const SHORTEST_WAIT_MS = 100

const ROUTES: Record<EntryType, { path: string; route: { key: string; endpoint: string; methods: readonly string[] } }> = {
    anime: { path: "/entry", route: API_ENDPOINTS.ANIME_ENTRIES.GetAnimeEntry },
    manga: { path: "/manga/entry", route: API_ENDPOINTS.MANGA.GetMangaEntry },
}

type Setup = { queryClient: QueryClient; password: () => string | undefined; enabled: () => boolean }
let setup: Setup | undefined

const queue = new Map<string, Entry>()
const loading = new Set<string>()
const loadedAt = new Map<string, number>()
let timer: ReturnType<typeof setTimeout> | undefined
let stock = STOCK
let refilledAt = Date.now()

const nameOf = ({ type, id }: Entry) => `${type}:${id}`
const queryKeyOf = ({ type, id }: Entry) => [ROUTES[type].route.key, id]

/** The entry a link inside the app opens */
export function entryOfHref(href: Nullish<string>): Entry | null {
    if (!href || /^[a-z][a-z\d+.-]*:/i.test(href)) return null
    const [path, query] = href.split("#")[0].split("?")
    const page = path.replace(/\/+$/, "")
    const type = (["anime", "manga"] as const).find(candidate => ROUTES[candidate].path === page)
    const id = new URLSearchParams(query ?? "").get("id")
    return type && id ? { type, id } : null
}

function isWarm(entry: Entry, { queryClient }: Setup): boolean {
    const latest = Math.max(loadedAt.get(nameOf(entry)) ?? 0, queryClient.getQueryState(queryKeyOf(entry))?.dataUpdatedAt ?? 0)
    return Date.now() - latest < FRESH_MS
}

/** Milliseconds until a request may go out */
function waitForStock(): number {
    const now = Date.now()
    const refills = Math.floor((now - refilledAt) / REFILL_MS)
    stock = Math.min(STOCK, stock + refills)
    refilledAt += refills * REFILL_MS
    return stock > 0 ? 0 : Math.max(SHORTEST_WAIT_MS, refilledAt + REFILL_MS - now)
}

function stop() {
    queue.clear()
    clearTimeout(timer)
    timer = undefined
}

function scheduleNext() {
    if (timer !== undefined || !queue.size) return
    timer = setTimeout(() => {
        timer = undefined
        loadNext()
    }, waitForStock())
}

function loadNext() {
    if (!setup?.enabled()) return stop()
    const [next] = queue
    if (next && waitForStock() === 0) {
        const [name, entry] = next
        queue.delete(name)
        // the page itself may have loaded it meanwhile
        if (!isWarm(entry, setup)) {
            stock--
            void load(entry, setup)
        }
    }
    scheduleNext()
}

async function load(entry: Entry, { queryClient, password }: Setup) {
    const name = nameOf(entry)
    const { endpoint, methods } = ROUTES[entry.type].route
    loading.add(name)
    try {
        // fetchQuery, not prefetchQuery: that one hides whether it worked
        await queryClient.fetchQuery({
            queryKey: queryKeyOf(entry),
            queryFn: () => buildSeaQuery({
                endpoint: endpoint.replace("{id}", entry.id),
                method: methods[0] as "GET",
                password: password(),
            }),
            staleTime: FRESH_MS,
            gcTime: KEPT_MS,
        })
        loadedAt.set(name, Date.now())
    }
    catch {
        // the page asks again and shows the error itself
    }
    finally {
        loading.delete(name)
    }
}

export function initEntryPreloader(
    queryClient: QueryClient,
    authTokenGetter: () => string | undefined,
    preloadEnabledGetter: () => boolean = () => true,
): void {
    setup = { queryClient, password: authTokenGetter, enabled: preloadEnabledGetter }
}

export function preloadMediaEntry(href: Nullish<string>): void {
    if (!setup) return
    if (!setup.enabled()) return stop()
    const entry = entryOfHref(href)
    if (!entry) return
    const name = nameOf(entry)
    if (queue.has(name) || loading.has(name) || isWarm(entry, setup)) return

    queue.set(name, entry)
    if (queue.size > QUEUE_LIMIT) queue.delete(queue.keys().next().value!)
    scheduleNext()
}

/** How long a page may use the preloaded data before it asks again */
export function getEntryPreloadStaleTime(type: EntryType, id: Nullish<string | number>): number {
    const at = id ? loadedAt.get(nameOf({ type, id: String(id) })) : undefined
    return at === undefined ? 0 : Math.max(0, FRESH_MS - (Date.now() - at))
}
