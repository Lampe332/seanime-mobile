type Timed = { interval: { startTime: number, endTime: number } }

function usable<T extends Timed>(entry: T | null | undefined): T | null {
    if (!entry) return null
    const { startTime, endTime } = entry.interval
    return Number.isFinite(startTime) && Number.isFinite(endTime) && startTime >= 0 && endTime > startTime ? entry : null
}

/** Drops times that cannot be right, and an ending that begins before the opening is over */
export function normalizeAniSkipData<T extends Timed>(skipData: { op: T | null, ed: T | null } | undefined): { op: T | null, ed: T | null } {
    const op = usable(skipData?.op)
    const ed = usable(skipData?.ed)
    const overlap = !!op && !!ed && ed.interval.startTime <= op.interval.endTime
    return { op, ed: overlap ? null : ed }
}
