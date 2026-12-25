import { clockMoved, HOUR_MS } from "@/lib/helpers/clock-step"
import { format } from "date-fns/format"
import React from "react"
import { AppState } from "react-native"

/**
 * Now, moved on once per step, at local midnight and when the app comes back to the front: a page left open overnight
 * keeps neither yesterday's "today" nor yesterday's range. Between two steps it stays the same, so query keys hold.
 */
export function useClock(stepMs: number = HOUR_MS): number {
    const [now, setNow] = React.useState(() => Date.now())
    React.useEffect(() => {
        const check = () => setNow(shown => clockMoved(shown, Date.now(), stepMs) ? Date.now() : shown)
        const timer = setInterval(check, 60_000)
        const sub = AppState.addEventListener("change", state => {
            if (state === "active") check()
        })
        return () => {
            clearInterval(timer)
            sub.remove()
        }
    }, [stepMs])
    return now
}

/** Today's local date, "yyyy-MM-dd" */
export function useToday(): string {
    return format(useClock(), "yyyy-MM-dd")
}
