import { switchedStreamStart } from "@/features/onlinestream/logic/onlinestream-player.atoms"
import React from "react"

/** Where and how the next stream starts; follows what the player reports of the running one */
export function useStreamPlace() {
    const [startSeconds, setStartSeconds] = React.useState<number | undefined>(undefined)
    // a stream switched while paused loads paused (switchedStreamStart); pausedRef follows what the player reports
    const [startPaused, setStartPaused] = React.useState(false)
    const [startPlaying, setStartPlaying] = React.useState(false)
    const pausedRef = React.useRef(false)
    const lastTimeRef = React.useRef(0)

    /** An episode of its own: from `seconds`, else from where the player remembers */
    const startAt = (seconds?: number) => {
        setStartSeconds(seconds)
        setStartPaused(false)
        setStartPlaying(false)
        pausedRef.current = false
        lastTimeRef.current = 0
    }
    /** Another source of the running episode carries on at the same place, paused if it was paused */
    const startWhereItIs = (active: boolean) => {
        // a stream that never showed a picture has no place of its own: the next one starts where it was to start
        if (active && lastTimeRef.current === 0) {
            setStartPaused(pausedRef.current)
            return
        }
        const next = switchedStreamStart(active, lastTimeRef.current, pausedRef.current)
        setStartSeconds(next.startSeconds)
        setStartPaused(next.startPaused)
        setStartPlaying(next.startPlaying)
    }
    /** The same source once more */
    const startAgain = (seconds?: number) => {
        if (seconds !== undefined) setStartSeconds(seconds)
        setStartPaused(false)
        // asked for by a tap, or by itself where it played: it plays, also when its source is settled only on a second load
        setStartPlaying(true)
    }
    /** The player closed */
    const closed = () => {
        setStartSeconds(undefined)
        setStartPaused(false)
    }
    /** The stream plays on without this page */
    const letGo = () => setStartSeconds(undefined)
    const onPlaying = (isPlaying: boolean) => {
        pausedRef.current = !isPlaying
        if (isPlaying) setStartPaused(false)
    }
    const onTime = (seconds: number) => {
        lastTimeRef.current = seconds
    }

    return { startSeconds, startPaused, startPlaying, startAt, startWhereItIs, startAgain, closed, letGo, onPlaying, onTime }
}
