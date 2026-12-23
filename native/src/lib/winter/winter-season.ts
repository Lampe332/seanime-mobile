// geschrieben nach: eigener Entwurf (Winter-Special "Erster Schnee")
import { addDays } from "date-fns/addDays"
import { format } from "date-fns/format"
import { parseISO } from "date-fns/parseISO"
import { atom } from "jotai"
import { atomWithStorage } from "@/lib/storage"
import type { MotionMode } from "@/lib/theme/ui-settings"

/** The day it last snowed on this device */
export type WinterSeen = { season: string, day: number }

/** The switch in Settings > Look > Screen (this device) */
export const winterSnowAtom = atomWithStorage<boolean>("sea-ui-settings-winter-snow", true)
export const winterSeenAtom = atomWithStorage<WinterSeen | null>("sea-ui-settings-winter-seen", null)
/** Test builds: another day than today (a long press on the switch); never stored, a restart brings the real day back. */
export const winterTestDayAtom = atom<string | null>(null)

/** The winter in the app: December 21 (day 1) to January 6 (day 17), named after the year it begins in; null outside. */
export function winterSeason(today: string): { id: string, day: number } | null {
    const [year, month, date] = today.split("-").map(Number)
    if (month === 12 && date >= 21) return { id: String(year), day: date - 20 }
    if (month === 1 && date <= 6) return { id: String(year - 1), day: date + 11 }
    return null
}

const MELTING = [10, 6, 3]

/** How deep the snow lies on a day of the winter, in dp: a little more every day until January 3, then it melts. */
export function snowDepth(day: number): number {
    return day <= 14 ? 8 + 0.5 * (day - 1) : MELTING[Math.min(day, 17) - 15]
}

export type SnowGate = {
    season: string
    day: number
    enabled: boolean
    motion: MotionMode
    seen: WinterSeen | null
    /** Home is the page on screen */
    inFront: boolean
    miniPlayer: boolean
    tour: boolean
    introOver: boolean
}

/** Whether the winter has its turn now: once a day, on Home, with nothing else on the screen. */
export function winterTurn({ season, day, enabled, seen, inFront, miniPlayer, tour, introOver }: SnowGate): boolean {
    return enabled && inFront && !miniPlayer && !tour && introOver && !(seen?.season === season && seen.day === day)
}

/** Whether snow falls now; with reduced motion only the greeting comes (isFirstSnow). */
export function shouldSnow(gate: SnowGate): boolean {
    return winterTurn(gate) && gate.motion !== "reduced"
}

/** The first snow of this winter: a longer fall and the greeting */
export function isFirstSnow(season: string, seen: WinterSeen | null): boolean {
    return seen?.season !== season
}

export function snowfallMs(first: boolean): number {
    return first ? 8000 : 5000
}

/** The day a long press on the switch jumps to (test builds): one on, or the next December 21 outside the winter. */
export function nextWinterDay(day: string): string {
    const next = format(addDays(parseISO(day), 1), "yyyy-MM-dd")
    return winterSeason(next) ? next : `${next.slice(0, 4)}-12-21`
}
