// geschrieben nach: lib/account/sync-clock.ts (Takt), core/account/sync.ts (Auslöser "change") und account-server/src/routes.ts (UPLOAD_LIMIT)

/*
 * Uploads a change of synced data by itself: once it has been quiet for a moment, or while something keeps changing (the
 * playback position, a slider) once a minute. It only looks at a mark that changes with the data, so nothing that writes
 * has to know of the sync; what the sync itself wrote changes the mark too, and the engine then finds the package
 * unchanged and asks the server nothing. A failure is left to the 5-minute clock (sync-clock.ts).
 */

/** How often the mark is looked at while the app is in front */
export const CHANGE_LOOK_MS = 2500
export const CHANGE_QUIET_MS = 5 * 1000
export const CHANGE_GAP_MS = 60 * 1000
/**
 * The server takes 30 uploads an hour from all devices of an account together. After a few in the last hour a device
 * keeps to the clock's 5 minutes: at most 17 an hour, however long something keeps changing.
 */
export const CHANGE_QUICK_UPLOADS = 6
export const CHANGE_LONG_GAP_MS = 5 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

type ChangeDeps = {
    /** A mark of the synced data: another one than before means something changed */
    mark: () => Promise<string>
    /** Signed in, with the key on this device */
    ready: () => boolean
    online: () => boolean
    /** One sync; false when there was nothing to send and the server was not asked */
    sync: () => Promise<boolean>
    now: () => number
    /** Calls `run` every `ms` until the returned function is called */
    every: (ms: number, run: () => void) => () => void
}

export function createChangeSync(deps: ChangeDeps) {
    let stopTimer: (() => void) | null = null
    let busy = false
    let seen: string | null = null
    let firstChange: number | null = null
    let lastChange = 0
    let asked: number[] = []

    const due = (now: number) => {
        if (firstChange === null) return false
        if (now - lastChange < CHANGE_QUIET_MS && now - firstChange < CHANGE_GAP_MS) return false
        // a time ahead of now: the clock was set back since
        asked = asked.filter(at => at <= now && now - at < HOUR_MS)
        const gap = asked.length >= CHANGE_QUICK_UPLOADS ? CHANGE_LONG_GAP_MS : CHANGE_GAP_MS
        return asked.length === 0 || now - asked[asked.length - 1] >= gap
    }

    const look = async () => {
        if (busy || !deps.ready()) return
        busy = true
        try {
            const mark = await deps.mark()
            const now = deps.now()
            if (seen !== null && mark !== seen) {
                lastChange = now
                firstChange ??= now
            }
            seen = mark
            // left meanwhile: the sync on leaving takes the change along
            if (!stopTimer || !deps.online() || !due(now)) return
            firstChange = null
            asked.push(now)
            if (!(await deps.sync())) asked = asked.filter(at => at !== now)
        }
        catch {
            // the 5-minute clock tries again
        }
        finally {
            busy = false
        }
    }

    return {
        /** The app is in front: the first look only notes how things are */
        front() {
            stopTimer?.()
            stopTimer = deps.every(CHANGE_LOOK_MS, () => void look())
            void look()
        },
        stop() {
            stopTimer?.()
            stopTimer = null
        },
    }
}
