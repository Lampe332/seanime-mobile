import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/language/app-language"
import { playerSleepTimerAtom } from "@/features/player/logic/video-core.atoms"
import { useAtom } from "jotai"
import React from "react"
import { countdownTick, sleepTimerExpired } from "./player-logic"

/** Counts the seconds before the next episode down */
export function useCountdown(countdown: number | null, setCountdown: (seconds: number | null) => void, onEnd: () => void) {
    const playNext = React.useEffectEvent(onEnd)
    React.useEffect(() => {
        if (countdown === null) return
        const timer = setTimeout(() => {
            const next = countdownTick(countdown)
            setCountdown(next.seconds)
            if (next.play) playNext()
        }, 1000)
        return () => clearTimeout(timer)
    }, [countdown, setCountdown])

}

/**
 * Pauses at the time the sleep timer was set to; one that ran out while no player was open is dropped. Timers stand
 * still in picture in picture and behind another app, so the player also calls `checkSleepTimer` with its progress.
 */
export function useSleepTimer(onFired: () => void) {
    const t = useTr()
    const [sleepTimer, setSleepTimer] = useAtom(playerSleepTimerAtom)
    const fire = () => {
        onFired()
        setSleepTimer(null)
        toast.info(t("Sleep timer: paused", "Sleep-Timer: pausiert"))
    }
    const sleepTimerFired = React.useEffectEvent(fire)
    const sleepTimerRead = React.useRef(false)
    React.useEffect(() => {
        const opened = !sleepTimerRead.current
        sleepTimerRead.current = true
        if (typeof sleepTimer !== "number") return
        if (opened && sleepTimerExpired(sleepTimer, Date.now())) {
            setSleepTimer(null)
            return
        }
        const timer = setTimeout(() => sleepTimerFired(), Math.max(sleepTimer - Date.now(), 0))
        return () => clearTimeout(timer)
    }, [sleepTimer, setSleepTimer])

    const checkSleepTimer = () => {
        if (sleepTimerExpired(sleepTimer, Date.now())) fire()
    }
    return [sleepTimer, setSleepTimer, checkSleepTimer] as const
}
