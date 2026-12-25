

/** Runs once this many frames are drawn; the returned function calls it off */
export function afterFrames(count: number, run: () => void) {
    let left = count
    let frame = requestAnimationFrame(function step() {
        left -= 1
        if (left > 0) frame = requestAnimationFrame(step)
        else run()
    })
    return () => cancelAnimationFrame(frame)
}

/** How long close() waits for mpv to drop its surface before the player unmounts anyway. */
export const EXIT_WAIT_MS = 1000

export function wait(ms: number) {
    return new Promise<void>(resolve => setTimeout(resolve, ms))
}
