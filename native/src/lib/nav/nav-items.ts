import { type AppLanguage, translate } from "@/lib/language/app-language"
import type { MobileIconName } from "@/lib/mobile-icons/mobile-icons"

/*
 * The app's navigation entries: the bottom bar or tablet rail, and the Menu for the rest.
 *
 * Entry labels stay English: they are the storage keys of the order and the hidden entries (the old app kept them in
 * localStorage under the keys below). Only the shown text is translated (navLabel).
 */
export const NAV_STORAGE_KEYS = {
    order: "__seanime_nav_order",
    placement: "__seanime_nav_placement",
    items: "__seanime_nav_items_full",
    floatHidden: "__seanime_float_hidden",
    floatOrder: "__seanime_float_order",
} as const

/** Entries in the bottom bar before it shrinks its icons and labels (the Menu button counts) */
export const MAX_NAV_ITEMS = 7

export type NavItem = {
    id: string
    /** route; null for the Menu button */
    href: string | null
    label: string
    matchExact: boolean
    placement: "nav" | "float"
    isMenu?: boolean
}

const DOWNLOADS_ITEM: NavItem = { id: "android-downloads", href: "/android-downloads", label: "Downloads", matchExact: true, placement: "nav" }

/**
 * The bar of a new install: Home, My Lists, Discover, Downloads, More. Search floats: it is listed in More and sits
 * as a magnifier in the heads of Home and Discover. A saved bar keeps its own entries (resolveNavItems); "Reset navigation"
 * (Settings › App) brings this one. The More button keeps id "menu" and the old storage key "Menu" (saved bars hold it).
 */
export const DEFAULT_NAV_ITEMS: NavItem[] = [
    { id: "home", href: "/", label: "Home", matchExact: true, placement: "nav" },
    { id: "lists", href: "/lists", label: "My Lists", matchExact: false, placement: "nav" },
    { id: "discover", href: "/discover", label: "Discover", matchExact: false, placement: "nav" },
    { id: "search", href: "/search", label: "Search", matchExact: false, placement: "float" },
    DOWNLOADS_ITEM,
    { id: "menu", href: null, label: "Menu", matchExact: false, placement: "nav", isMenu: true },
]

/** Destinations the bar never shows again (the desktop torrent pages the Android app removed) */
const REMOVED_HREF = /^\/(torrent-list|torrent-client|auto-downloader)(\/|$)/

function navigationPath(href: string | null) {
    if (!href || href === "#") return ""
    return href.split(/[?#]/)[0].replace(/(.)\/+$/, "$1")
}

/** The old Offline entry (/sync) was replaced by Downloads; a saved bar drops it */
function isRemovedOfflineItem(item: Pick<NavItem, "href">) {
    return navigationPath(item.href) === "/sync"
}

function normKey(s: string | null | undefined) {
    return String(s || "").trim().toLowerCase()
}

/** Two entries point to the same destination when label (case-insensitive) or href match. */
function sameTarget(a: NavItem, b: NavItem) {
    if (normKey(a.label) && normKey(a.label) === normKey(b.label)) return true
    return !!a.href && !!b.href && a.href !== "#" && a.href === b.href
}

function normalize(raw: unknown): NavItem | null {
    if (!raw || typeof raw !== "object") return null
    const it = raw as Partial<NavItem>
    if (!it.id) return null
    return {
        id: it.id,
        href: it.href !== undefined ? it.href : null,
        label: it.label || it.id,
        matchExact: !!it.matchExact,
        placement: it.placement === "float" ? "float" : "nav",
        isMenu: !!it.isMenu,
    }
}

function inSavedOrder(items: NavItem[], order: unknown[]) {
    const rank = new Map(order.map((id, i) => [String(id), i]))
    return [...items].sort((a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER))
}

/**
 * The bar's entries from what is stored : the full saved list if
 * there is one, else the defaults with the saved placement and order; always with Downloads, never the removed pages,
 * duplicates merged (a "nav" placement wins).
 */
export function resolveNavItems(stored: { items?: unknown, placement?: unknown, order?: unknown }): NavItem[] {
    let items: NavItem[] = []
    if (Array.isArray(stored.items)) {
        items = stored.items.map(normalize).filter((n): n is NavItem => !!n && !isRemovedOfflineItem(n))
    }
    if (!items.length) {
        items = DEFAULT_NAV_ITEMS.map(d => ({ ...d }))
        if (stored.placement && typeof stored.placement === "object") {
            const placement = stored.placement as Record<string, unknown>
            for (const it of items) {
                if (placement[it.id] === "nav" || placement[it.id] === "float") it.placement = placement[it.id] as NavItem["placement"]
            }
        }
        if (Array.isArray(stored.order)) items = inSavedOrder(items, stored.order)
    }
    if (!items.some(it => it.id === DOWNLOADS_ITEM.id || navigationPath(it.href) === DOWNLOADS_ITEM.href)) items.push({ ...DOWNLOADS_ITEM })
    items = items.filter(it => !REMOVED_HREF.test(it.href || ""))

    const out: NavItem[] = []
    for (const it of items) {
        if (it.isMenu) {
            out.push(it)
            continue
        }
        const i = out.findIndex(o => !o.isMenu && sameTarget(o, it))
        if (i < 0) out.push(it)
        else if (out[i].placement !== "nav" && it.placement === "nav") out[i] = it
    }
    return out
}

/** Whether `item` is the page at `pathname` */
export function isActive(item: NavItem, pathname: string) {
    if (item.isMenu || !item.href) return false
    if (item.matchExact) return pathname === item.href
    return pathname === item.href || pathname.startsWith(item.href + "/")
}

/**
 * The one entry the bar (or the tablet rail) lights up: More while its panel is open, else the page's entry; a page
 * opened from More (its screens and the entries given back to it) lights More, a floating Search lights Discover while
 * Discover is in the bar (L3, tablet rail lit More); null for a page
 * that is neither (an anime page). S22: the open panel lit More and Home at once; (Pixel Tablet) Settings or
 * Extensions lit nothing.
 */
export function navHighlight(items: NavItem[], pathname: string, menuOpen: boolean): string | null {
    const more = items.find(item => item.isMenu)?.id ?? null
    if (menuOpen) return more
    const own = items.find(item => item.placement === "nav" && isActive(item, pathname))
    if (own) return own.id
    // a page opened from another one lights that one's entry (Search, a magnifier in the heads of Home and Discover: Discover)
    const parent = parentPage(pathname)
    if (parent) {
        const entry = items.find(item => item.placement === "nav" && isActive(item, parent))
        if (entry) return entry.id
    }
    return MORE_PAGES.some(page => isActive(page, pathname) || (!!parent && isActive(page, parent))) ? more : null
}

/**
 * Pages without an entry of their own and the page they are opened from: Search floats in the heads of Discover, the
 * yearly review opens from My Lists, the custom sources from Extensions, the winter gift stands on Home. An anime's, staff's or studio's page has none.
 */
const PARENT_PAGES: Record<string, string> = { "/gift": "/", "/search": "/discover", "/wrapped": "/lists", "/custom-sources": "/extensions" }

/**
 * New (pill, rail): the entry that stays lit as iOS 27 does it. A page without an entry of its own keeps the one it was
 * opened from: More when the More panel opened it (`menuPage`; Search from More once lit Discover), the tab
 * whose head opened Search, else the last lit entry (`origin`).
 */
export function keptHighlight(items: NavItem[], pathname: string, menuOpen: boolean, origin: string | null, menuPage: string | null, rail = false): string | null {
    const lit = navHighlight(items, pathname, menuOpen)
    if (menuOpen) return lit
    if (items.some(item => item.placement === "nav" && isActive(item, pathname))) return lit
    const more = items.find(item => item.isMenu)?.id ?? null
    if (menuPage && more && (pathname === menuPage || pathname.startsWith(menuPage + "/"))) return more
    if (parentPage(pathname) && origin) return origin
    // the tablet rail shows the page's own entry (Settings lights More), an anime page lights none
    if (rail) return lit
    // a More page reached by a link (the avatar's Account on My lists) keeps the tab it was opened from
    if (lit === more && origin && origin !== more) return origin
    return lit ?? origin
}

/**
 * The entry lit for any style. New (`keep`) keeps the origin everywhere; Classic keeps it where a page has a
 * lit entry anyway (Search from More lights More, Account from My lists stays on My lists), an anime page lights none as in 4.5.
 */
export function originHighlight(items: NavItem[], pathname: string, menuOpen: boolean, origin: string | null, menuPage: string | null, keep: boolean, rail = false): string | null {
    const kept = keptHighlight(items, pathname, menuOpen, origin, menuPage, rail)
    if (keep) return kept
    return navHighlight(items, pathname, menuOpen) === null ? null : kept
}

/** The pages gone through and the entry each one had lit (`lit` stays the last lit one where a page lights none) */
export type LitTrail = { path: string, lit: string | null }[]

/**
 * What the page at `pathname` starts from. Back returns to the entry the page had lit itself: Settings from More, then
 * Discover, then Back kept Discover lit.
 */
export function litOrigin(trail: LitTrail, pathname: string): string | null {
    return (wentBack(trail, pathname) ? trail[trail.length - 2] : trail[trail.length - 1])?.lit ?? null
}

/** The trail with the page now shown; the same array while nothing changed */
export function nextLitTrail(trail: LitTrail, pathname: string, lit: string | null): LitTrail {
    const known = wentBack(trail, pathname) ? trail.slice(0, -1) : trail
    const top = known[known.length - 1]
    if (top?.path !== pathname) return [...known.slice(-19), { path: pathname, lit: lit ?? top?.lit ?? null }]
    return lit && lit !== top.lit ? [...known.slice(0, -1), { path: pathname, lit }] : known
}

function wentBack(trail: LitTrail, pathname: string) {
    return trail[trail.length - 1]?.path !== pathname && trail[trail.length - 2]?.path === pathname
}

function parentPage(pathname: string): string | null {
    const key = Object.keys(PARENT_PAGES).find(page => pathname === page || pathname.startsWith(page + "/"))
    return key ? PARENT_PAGES[key] : null
}

const NAV_LABELS_DE: Record<string, string> = {
    "Home": "Start", "My Lists": "Meine Listen", "My lists": "Meine Listen", "Discover": "Entdecken", "Search": "Suche",
    "Menu": "Menü", "Schedule": "Sendeplan", "Scan summaries": "Scan-Berichte", "History": "Verlauf", "More": "Mehr",
    "Refresh AniList": "AniList aktualisieren", "Refresh MyAnimeList": "MyAnimeList aktualisieren", "Extensions": "Erweiterungen", "Settings": "Einstellungen",
    "Sign out": "Abmelden", "Sign in": "Anmelden", "Login": "Anmelden",
    // added by the native app
    "Downloads": "Downloads", "Server status": "Server-Status", "Building blocks": "Bausteine", "Customize Home": "Startseite anpassen",
}

/** The shown text of an entry; the label itself stays the English key */
export function navLabel(label: string, language: AppLanguage) {
    return translate(language, label, NAV_LABELS_DE[label] || label)
}

/** The word of a bar entry: the More button says "More" whatever its stored key ("Menu" in saved bars) */
export function navItemLabel(item: Pick<NavItem, "label" | "isMenu">, language: AppLanguage) {
    return navLabel(item.isMenu ? "More" : item.label, language)
}

/**
 * The words of the entries the bottom bar can show, as tab labels of their own: a catalog may shorten one that does not
 * fit the bar ("Téléchargements" -> "Téléch."), while the menu and the screen titles keep the full word.
 */
const NAV_TAB_LABELS: Record<string, [string, string]> = {
    "Home": ["[tab] Home", "Start"], "My Lists": ["[tab] My Lists", "Listen"], "Discover": ["[tab] Discover", "Entdecken"],
    "Search": ["[tab] Search", "Suche"], "Menu": ["[tab] Menu", "Menü"], "More": ["[tab] More", "Mehr"], "Downloads": ["[tab] Downloads", "Downloads"],
    "Updates": ["[tab] Updates", "Updates"], "Schedule": ["[tab] Schedule", "Sendeplan"], "History": ["[tab] History", "Verlauf"],
    "Manga": ["[tab] Manga", "Manga"], "Scan summaries": ["[tab] Scans", "Scans"], "Extensions": ["[tab] Extensions", "Erweiterungen"],
    "Settings": ["[tab] Settings", "Einstellungen"], "Building blocks": ["[tab] Blocks", "Bausteine"],
}

/** The label of an entry in the bottom bar or the tablet rail; an entry without a tab label shows its menu word. */
export function navTabLabel(label: string, language: AppLanguage) {
    const pair = NAV_TAB_LABELS[label]
    return pair ? translate(language, ...pair) : navLabel(label, language)
}

/** navTabLabel of a bar entry; the More button shows "[tab] More" (navItemLabel) */
export function navItemTabLabel(item: Pick<NavItem, "label" | "isMenu">, language: AppLanguage) {
    return navTabLabel(item.isMenu ? "More" : item.label, language)
}

const ICON_BY_ID: Record<string, MobileIconName> = {
    "home": "home", "lists": "lists", "discover": "discover", "search": "search", "menu": "menu", "android-downloads": "download",
}
const ICON_BY_ROUTE: Record<string, MobileIconName> = {
    "/": "home", "/lists": "lists", "/discover": "discover", "/search": "search", "/android-downloads": "download",
    "/settings": "settings", "/extensions": "extensions", "/manga": "manga", "/schedule": "calendar",
}

export function navIcon(item: Pick<NavItem, "id" | "href">): MobileIconName {
    return ICON_BY_ID[item.id] || ICON_BY_ROUTE[navigationPath(item.href)] || "fallback"
}

/**
 * The Menu's entries, in its order. `ready` marks the ones whose native screen
 * exists; the menu lists only those, so it never leads to an empty page. E2 sets ready as each screen arrives.
 */
type MenuEntry = { id: string, href: string, label: string, icon: MobileIconName, ready: boolean }

export const MENU_ENTRIES: MenuEntry[] = [
    { id: "updates", href: "/updates", label: "Updates", icon: "bell", ready: true },
    { id: "schedule", href: "/schedule", label: "Schedule", icon: "calendar", ready: true },
    { id: "history", href: "/history", label: "History", icon: "history", ready: true },
    { id: "manga", href: "/manga", label: "Manga", icon: "manga", ready: true },
    { id: "scan-summaries", href: "/scan-summaries", label: "Scan summaries", icon: "report", ready: true },
    { id: "extensions", href: "/extensions", label: "Extensions", icon: "extensions", ready: true },
    { id: "settings", href: "/settings", label: "Settings", icon: "settings", ready: true },
    // native-app pages: the server state (E0's test screen) and the catalogue of building blocks. Development aids the old
    // menu never had, so only dev builds list them; the routes stay reachable by link.
    { id: "building-blocks", href: "/building-blocks", label: "Building blocks", icon: "grip", ready: __DEV__ },
]

/**
 * The pages More can lead to (navHighlight): every bar destination (one given back to More) and the Menu's screens, these
 * exactly (a manga's page under /manga is opened from a card, not from More)
 */
const MORE_PAGES: NavItem[] = [
    ...DEFAULT_NAV_ITEMS.filter(item => !item.isMenu),
    ...MENU_ENTRIES.map(entry => ({ id: entry.id, href: entry.href, label: entry.label, matchExact: true, placement: "float" as const })),
]

/*
 * Customize navigation (opened from Settings › App › Navigation): a tap moves an entry between
 * the bar and the Menu, the bar holds at most MAX_NAV_ITEMS (the Menu button counts and always stays). Each change is
 * stored at once under the old keys (saveNavState), so the bar follows while the editor is open.
 */

/** What the Menu lists: bar entries given back to it, then the screens of MENU_ENTRIES that are ready and not in the bar */
type MenuTarget = { id: string, label: string, href: string, icon: MobileIconName }

export function menuTargets(items: NavItem[]): MenuTarget[] {
    const bar = items.filter(it => it.placement === "nav" && !it.isMenu)
    const out: MenuTarget[] = []
    const add = (target: MenuTarget) => {
        const asItem = { ...target, matchExact: false, placement: "float" as const }
        if (bar.some(b => sameTarget(b, asItem))) return
        if (out.some(o => sameTarget({ ...o, matchExact: false, placement: "float" }, asItem))) return
        out.push(target)
    }
    for (const it of items) {
        if (it.placement === "float" && !it.isMenu && it.href) add({ id: it.id, label: it.label, href: it.href, icon: navIcon(it) })
    }
    for (const entry of MENU_ENTRIES) {
        if (entry.ready) add({ id: entry.id, label: entry.label, href: entry.href, icon: entry.icon })
    }
    return out
}

/** Entries in the bar, the Menu button included */
export function navCount(items: NavItem[]) {
    return items.filter(it => it.placement === "nav").length
}

/** After the last bar entry, or in front of the Menu button when that is the last one (defaultNavInsertIndex) */
function insertIndex(items: NavItem[]) {
    let last = -1
    items.forEach((it, i) => {
        if (it.placement === "nav") last = i
    })
    if (last === -1) return items.length
    return items[last].isMenu ? last : last + 1
}

export type NavEditResult = { items: NavItem[] } | { refused: "full" | "fixed" }

/** Gives a bar entry back to the Menu; the Menu button refuses (removeNavToFloat). */
export function moveToMenu(items: NavItem[], id: string): NavEditResult {
    const item = items.find(it => it.id === id)
    if (!item) return { items }
    if (item.isMenu) return { refused: "fixed" }
    return { items: items.map(it => it.id === id ? { ...it, placement: "float" } : it) }
}

/** Brings a Menu entry into the bar; nothing falls out, so a full bar refuses (addFloatToNav). */
export function moveToBar(items: NavItem[], target: Pick<MenuTarget, "label" | "href">): NavEditResult {
    if (navCount(items) >= MAX_NAV_ITEMS) return { refused: "full" }
    const probe: NavItem = { id: "", href: target.href, label: target.label, matchExact: false, placement: "float" }
    const existing = items.find(it => !it.isMenu && sameTarget(it, probe))
    if (existing?.placement === "nav") return { items }
    const rest = existing ? items.filter(it => it !== existing) : items
    const entry: NavItem = existing
        ? { ...existing, placement: "nav" }
        : { id: "__float_" + target.label.replace(/\W/g, "_"), href: target.href, label: target.label, matchExact: false, placement: "nav" }
    const next = [...rest]
    next.splice(Math.min(insertIndex(rest), next.length), 0, entry)
    return { items: next }
}

/** Moves a bar entry one place towards the start (-1) or the end (1) of the bar; Menu entries keep their places. */
export function moveInBar(items: NavItem[], id: string, delta: -1 | 1): NavItem[] {
    const bar = items.map((it, i) => ({ it, i })).filter(({ it }) => it.placement === "nav")
    const at = bar.findIndex(({ it }) => it.id === id)
    const to = at + delta
    if (at < 0 || to < 0 || to >= bar.length) return items
    const next = [...items]
    next[bar[at].i] = bar[to].it
    next[bar[to].i] = bar[at].it
    return next
}

/** The stored form (saveNavState): the full list, the order of the ids and the placement by id */
export function storedNavState(items: NavItem[]) {
    return {
        items,
        order: items.map(it => it.id),
        placement: Object.fromEntries(items.map(it => [it.id, it.placement])) as Record<string, NavItem["placement"]>,
    }
}
