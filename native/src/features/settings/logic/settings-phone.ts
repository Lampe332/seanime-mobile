import { contrastRatio, parseHexColor } from "@/lib/theme/palette"

/*
 * Logic of the settings screen (settings-phone*.tsx of the web app) that has no React in it: which area a link opens, when
 * the update notice may open by itself, and the value lists of the selects.
 */

export type SettingsSectionId = "account" | "trackers" | "seanime" | "ui" | "interface" | "playback" | "library" | "mediaserver" | "onlinestream" | "torrents" | "manga" | "nakama" | "logs" | "about"

/** The areas in the order of the list; `interface` is the 4.6.0 UI area right under Appearance (`ui`) */
export const SETTINGS_SECTIONS: SettingsSectionId[] = ["account", "trackers", "seanime", "ui", "interface", "playback", "library", "mediaserver", "onlinestream", "torrents", "manga", "nakama", "logs", "about"]

/**
 * `?tab=` of the desktop page (links, tours, the anime page's "turned off in the settings") to the area that holds it;
 * tabs of desktop-only features open the list.
 */
const TAB_SECTIONS: Record<string, SettingsSectionId> = {
    account: "account", trackers: "trackers", seanime: "seanime", local: "seanime", ui: "ui", interface: "interface", playback: "playback", "external-player-link": "playback", "media-player": "playback",
    mediastream: "playback", library: "library", mediaserver: "mediaserver", onlinestream: "onlinestream", torrent: "torrents", "torrent-client": "torrents",
    torrentstream: "torrents", debrid: "torrents", manga: "manga", nakama: "nakama", logs: "logs", about: "about",
}

export function sectionFromTab(tab: string | null | undefined): SettingsSectionId | null {
    if (!tab) return null
    return Object.prototype.hasOwnProperty.call(TAB_SECTIONS, tab) ? TAB_SECTIONS[tab] : null
}

/** The link word that opens the settings on their overview, also when an area was left open (Stresstest 14) */
export const SETTINGS_OVERVIEW_TAB = "overview"

/** The link that opens the settings on an area (`/settings?tab=…`) */
export function settingsHref(tab: string) {
    return `/settings?tab=${encodeURIComponent(tab)}`
}

export type Option = { value: string, label: string }

/** Opacity choices in steps of 5, plus a stored value between them */
export function opacityOptions(current: number): Option[] {
    const steps = Array.from({ length: 20 }, (_, i) => (i + 1) * 5)
    return [...new Set([...steps, current])].sort((a, b) => a - b).map(value => ({ value: String(value), label: `${value} %` }))
}

/** KB/s choices of the torrent client; a stored value that is not one of them stays visible */
export function limitOptions(values: number[], stored: number, unlimited: string): Option[] {
    const label = (kb: number) => kb === 0 ? unlimited : kb >= 1024 && kb % 1024 === 0 ? `${kb / 1024} MB/s` : `${kb} KB/s`
    const all = values.includes(stored) ? values : [...values, stored].sort((a, b) => a - b)
    return all.map(kb => ({ value: String(kb), label: label(kb) }))
}

/** A stored value the options no longer list stays visible instead of silently showing the first option */
export function withStoredOption(options: Option[], value: string, label: string = value): Option[] {
    return options.some(option => option.value === value) ? options : [...options, { value, label }]
}

/** The provider answered that the account's plan has no API access (TorBox: 403 PLAN_RESTRICTED_FEATURE); the key itself is fine. */
export function planRestricted(detail: string) {
    return /PLAN_RESTRICTED|not available on your plan|upgrade to a paid plan/i.test(detail)
}

/** The server's message of a failed key check, with the key blanked out in case a provider echoes it, at most 240 characters */
export function keyCheckDetail(failure: unknown, key: string) {
    const data = (failure as { response?: { data?: { error?: unknown } } } | null)?.response?.data
    const message = String(data?.error ?? "")
    return (key.length >= 4 ? message.split(key).join("•••") : message).slice(0, 240)
}

/** Whether a failed debrid save was the service refusing the new key (core/debrid saveDebridSettings keeps nothing then) */
export function keyRefused(failure: unknown) {
    return keyCheckDetail(failure, "").includes("refused the API key")
}

/** What the debrid switch saves: on only with a provider chosen (null: nothing is saved, the page shows a hint instead) */
export function debridSwitchPatch(checked: boolean, provider: string): { enabled: boolean } | null {
    return checked && !provider ? null : { enabled: checked }
}

/** What choosing a debrid provider saves: "None" ("-") also turns debrid off, which cannot run without one */
export function debridProviderPatch(next: string): { provider: string, enabled?: false } {
    return next === "-" || !next ? { provider: "", enabled: false } : { provider: next }
}

/** Bytes as the developer tools show them */
export function formatBytes(bytes: number) {
    if (!bytes) return "0 B"
    const units = ["B", "KB", "MB", "GB"]
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
    return `${parseFloat((bytes / Math.pow(1024, i)).toFixed(1))} ${units[i]}`
}

/** The check on a colour swatch: white on dark colours, black on light ones; undefined when the colour is no hex colour */
export function checkColorOn(color: string): string | undefined {
    const rgb = parseHexColor(color)
    if (!rgb) return undefined
    return contrastRatio(rgb, [255, 255, 255]) > contrastRatio(rgb, [0, 0, 0]) ? "#ffffff" : "#000000"
}
