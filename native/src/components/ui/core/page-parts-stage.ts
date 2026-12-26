/*
 * Which parts of a long page come back with it (page-parts.tsx), as plain rules.
 */

/**
 * Whether a part comes back in the page's first frame: it was in the window when the page was left, or it is in the window
 * with the page at its top (opened anew the page starts there). A part without a size cannot be judged, it stays on.
 */
export function partStaysOn({ top, height }: { top: number, height: number }, offset: number, windowHeight: number): boolean {
    if (!(height > 0)) return true
    const inWindow = (y: number) => y < windowHeight && y + height > 0
    return inWindow(top) || inWindow(top + offset)
}

/** The stage that takes in the next waiting part (parts with an order below the stage are on), Infinity once none waits */
export function nextPartStage(stage: number, orders: readonly number[]): number {
    const waiting = orders.filter(order => order >= stage)
    const next = Math.min(...waiting)
    return waiting.some(order => order > next) ? next + 1 : Infinity
}
