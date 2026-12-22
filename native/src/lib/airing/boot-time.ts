import AppNightMode from "../../../modules/app-night-mode"

/** One run of the phone since it was switched on; startedAt in epoch seconds */
export type Boot = { id: string, startedAt: number }

/**
 * Android drops planned notifications whose time passed while the phone was off, without showing them: its count of
 * starts and the time of the last one tell such a case apart. Null when the device does not say.
 */
export function readBoot(): Boot | null {
    try {
        const boot = AppNightMode?.boot()
        return boot ? { id: String(boot.count), startedAt: Math.floor(boot.startedAt / 1000) } : null
    }
    catch {
        return null
    }
}
