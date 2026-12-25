export const HOUR_MS = 60 * 60 * 1000

/** Whether the clock has to move on from `shown` to `now`: a new step of `stepMs`, another local day, or a clock set back */
export function clockMoved(shown: number, now: number, stepMs: number): boolean {
    return now < shown || Math.floor(now / stepMs) !== Math.floor(shown / stepMs)
        || new Date(now).toDateString() !== new Date(shown).toDateString()
}
