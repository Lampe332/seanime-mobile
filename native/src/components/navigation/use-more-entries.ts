import { appLanguageAtom, translate } from "@/lib/language/app-language"
import { type MobileIconName } from "@/lib/mobile-icons/mobile-icons"
import { menuTargets, type NavItem } from "@/lib/nav/nav-items"
import { useAllNavItems } from "@/lib/nav/nav-store"
import { useServerStatus } from "@/state/use-server-status"
import { useExtensionUpdateCount } from "@/features/extensions/logic/use-extension-updates"
import { useUpdatesCount } from "@/lib/updates/use-updates"
import { useAtomValue } from "jotai"
import React from "react"

/**
 * More: the panel that unfolds above the bar (phone) or beside the rail (tablet). On top
 * the profile head, then the destinations that are not in the bar (Search among them in the default bar). It lists only
 * screens that exist (MENU_ENTRIES.ready). Back or a tap outside closes it.
 */
/** A menu row that runs an action instead of opening a page (the sidebar's buttons, e.g. "Sign in") */
export type NavMenuAction = { id: string, label: string, icon: MobileIconName, onPress: () => void }

/**
 * More's entries for both layouts (Classic panel, New sheet): the bar entries given back to More (Customize navigation) and
 * the ready screens that are not in the bar, with their counts (Extensions: updates, Updates: new episodes/chapters)
 */
export function useMoreEntries(barItems: NavItem[]) {
    const language = useAtomValue(appLanguageAtom)
    const updates = useExtensionUpdateCount()
    const fresh = useUpdatesCount()
    const allItems = useAllNavItems()
    // Manga only while it is on (Settings › More › Manga)
    const librarySettings = useServerStatus()?.settings?.library
    const mangaEnabled = !!librarySettings?.enableManga
    // Scan summaries only once a library folder is set
    const hasLibrary = !!librarySettings?.libraryPath
    const entries = menuTargets(allItems).filter(e => !barItems.some(b => b.href === e.href)
        && (mangaEnabled || e.href !== "/manga")
        && (hasLibrary || e.href !== "/scan-summaries"))
    const count = (href: string | null) => href === "/extensions" ? updates : href === "/updates" ? fresh : undefined
    const countLabel = (href: string | null) => href === "/updates" ? translate(language, `${fresh} new`, `${fresh} neu`)
        : updates === 1 ? translate(language, "1 update available", "1 Update verfügbar")
            : translate(language, `${updates} updates available`, `${updates} Updates verfügbar`)
    return { entries, count, countLabel, language }
}

/** The props More takes in both layouts (Classic panel NavMenu, New sheet MoreSheet) */
export type MoreMenuProps = {
    open: boolean
    onClose: () => void
    pathname: string
    onOpen: (href: string) => void
    /** AniList's sign-in; the profile head opens the AniList accounts sheet instead, which has its own sign-in */
    onSignIn: () => void
    rail: boolean
    barItems: NavItem[]
    actions?: NavMenuAction[]
    /** above the entries: the app update panel (`#__seanime_update_menu_host`) */
    header?: React.ReactNode
    /** glass level C: the pages' layer draws the panel's glass (modules/liquid-glass), so no fill here */
    liquid?: boolean
    /** the panel's frame for that glass: x, y, width, height, corner radius in dp */
    onLiquidRect?: (rect: number[]) => void
}
