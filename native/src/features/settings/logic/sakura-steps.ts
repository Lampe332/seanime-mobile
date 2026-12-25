import React from "react"

// geschrieben nach: eigener Entwurf

/**
 * Counts from 0 to `count`, one step per frame. Both secrets of the About page (sakura-burst.tsx, thousand-emblem.tsx) draw
 * their pictures one after the other with it: all of them in the frame the scene opens in would hold it up. `atOnce` skips that.
 */
export function useDrawSteps(count: number, atOnce = false): number {
    const [step, setStep] = React.useState(atOnce ? count : 0)
    React.useEffect(() => {
        if (step >= count) return
        const frame = requestAnimationFrame(() => setStep(step + 1))
        return () => cancelAnimationFrame(frame)
    }, [step, count])
    return step
}
