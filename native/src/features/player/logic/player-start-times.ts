import { logger } from "@/lib/helpers/debug"
import React from "react"

const log = logger("PLAYER START")

type StartState = {
    id?: string
    /** the stream's address is there */
    address: boolean
    /** mpv has been given the address */
    handed: boolean
    opened: boolean
    picture: boolean
}

type StartTimes = { id: string, address: number, handed?: number, opened?: number, logged?: boolean }

/** When each step of a playback was first seen; steps of a playback before (another id) are dropped */
export function startTimesAfter(times: StartTimes | null, state: StartState, now: number): StartTimes | null {
    if (!state.id || !state.address) return null
    const next: StartTimes = times?.id === state.id ? { ...times } : { id: state.id, address: now }
    if (state.handed) next.handed ??= now
    if (state.opened) next.opened ??= now
    return next
}

/** The log line of a playback whose picture came at `now`: milliseconds since its address was there, never the address */
export function startTimesLine(times: StartTimes, now: number): string {
    const since = (at: number | undefined) => at === undefined ? "?" : String(Math.round(at - times.address))
    return `ms since the address: handed to mpv ${since(times.handed)}, file opened ${since(times.opened)}, first picture ${since(now)}`
}

/** One line in the log per playback: how long the player took from the address to the first picture */
export function useStartTimes({ id, address, handed, opened, picture }: StartState) {
    const times = React.useRef<StartTimes | null>(null)
    React.useEffect(() => {
        const now = performance.now()
        times.current = startTimesAfter(times.current, { id, address, handed, opened, picture }, now)
        if (!picture || !times.current || times.current.logged) return
        times.current.logged = true
        log.info(startTimesLine(times.current, now))
    }, [id, address, handed, opened, picture])
}
