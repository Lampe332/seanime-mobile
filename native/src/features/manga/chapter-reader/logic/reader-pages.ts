/*
 * What the paged reader keeps mounted and how sharp a zoomed page is drawn (chapter-horizontal-reader.tsx, chapter-page.tsx).
 */

/**
 * The pages of the step and of the one after it, each in page order. The next step is mounted hidden, so turning shows a
 * decoded picture; only that one, as every page takes some 10 to 30 MB.
 */
export function mountedPages(map: Record<number, number[]>, step: number): { current: number[], ahead: number[] } {
    const current = map[step] ?? []
    return { current, ahead: current.length ? map[step + 1] ?? [] : [] }
}

/** The most pixels a zoomed page is decoded to (64 MB) */
const SHARP_MAX_PIXELS = 16_000_000
const SHARP_MAX = 2

/**
 * How much larger than its place a page is decoded while a gesture zooms it. expo-image shrinks a picture to its view, so
 * a zoomed page was that small picture blown up. 1 when there is nothing to gain within the memory limit.
 */
export function sharpFactor(width: number, height: number, density: number) {
    const pixels = width * height * density * density
    if (!(pixels > 0)) return 1
    const factor = Math.min(SHARP_MAX, Math.sqrt(SHARP_MAX_PIXELS / pixels))
    return factor < 1.2 ? 1 : factor
}
