// geschrieben nach: eigener Entwurf (Easter Egg "Tausend Lichter"); mulberry32 ist ein bekannter, freier Zufallsgenerator

/*
 * The 1,000 downloads piece in Settings → About: 1,000 dots form the number 1000 in ten waves, then 20 gold stars fly in
 * and form a crown above it. Everything here is pure (no React, no storage) so the picture can be tested.
 */

/** Milliseconds from fading in. */
export const STARS_TIME = {
    backdrop: 240,
    waveStart: 300, waveStep: 190, waveFade: 260,
    peak: 2270, pulse: 420,
    starStart: 2450, starStep: 45, starFlight: 620,
    headline: 3300, body: 3450, card: 4000, rise: 320,
    twinkle: 900, close: 200,
} as const
export const WAVES = 10
export const DOTS_PER_WAVE = 100
export const STAR_COUNT = 20
export const VIEW = { width: 164, height: 70 } as const
export const STAR_GOLD = ["#f7c948", "#fde68a"] as const

/** Four-pointed spark, viewBox 0 0 24 24. */
export const SPARK_PATH = "M12 0C12.9 7.2 16.8 11.1 24 12C16.8 12.9 12.9 16.8 12 24C11.1 16.8 7.2 12.9 0 12C7.2 11.1 11.1 7.2 12 0Z"

/** mulberry32: the same seed always gives the same sequence, each value 0 <= r < 1. */
export function seeded(seed: number): () => number {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6D2B79F5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

const DIGIT_ONE = [".#", "##", ".#", ".#", ".#", ".#", ".#"] as const
const DIGIT_ZERO = [".##.", "#..#", "#..#", "#..#", "#..#", "#..#", ".##."] as const
/** The digits of "1000" with the x where each one starts (cells of 10 x 10 units). */
const DIGITS: { rows: readonly string[], x: number }[] = [
    { rows: DIGIT_ONE, x: 0 },
    { rows: DIGIT_ZERO, x: 28 },
    { rows: DIGIT_ZERO, x: 76 },
    { rows: DIGIT_ZERO, x: 124 },
]
const CELL = 10
const round2 = (n: number) => Math.round(n * 100) / 100

export type Dot = { x: number, y: number }

/** 1,000 dots that form "1000", shuffled (Fisher-Yates with the same random) and split into 10 waves of 100. */
export function thousandDots(random: () => number = seeded(1000)): Dot[][] {
    const dots: Dot[] = []
    for (const digit of DIGITS) {
        digit.rows.forEach((row, rowIndex) => {
            for (let col = 0; col < row.length; col++) {
                if (row[col] !== "#") continue
                const cellX = digit.x + col * CELL
                const cellY = rowIndex * CELL
                for (let i = 0; i < 4; i++) {
                    for (let j = 0; j < 5; j++) {
                        const jitterX = (random() - 0.5) * 0.9
                        const jitterY = (random() - 0.5) * 0.9
                        dots.push({ x: round2(cellX + 1.25 + 2.5 * i + jitterX), y: round2(cellY + 1 + 2 * j + jitterY) })
                    }
                }
            }
        })
    }
    for (let i = dots.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        const swap = dots[i]!
        dots[i] = dots[j]!
        dots[j] = swap
    }
    return Array.from({ length: WAVES }, (_, k) => dots.slice(k * DOTS_PER_WAVE, (k + 1) * DOTS_PER_WAVE))
}

/** One SVG path per wave: every dot is `M{x} {y}h0.01`, drawn with a round line cap. */
export function wavePath(dots: Dot[]): string {
    return dots.map(dot => `M${dot.x} ${dot.y}h0.01`).join("")
}

export type StageLayout = { side: boolean, emblemWidth: number, emblemHeight: number, numberTop: number, numberHeight: number }

export function stageLayout(width: number, height: number, isTablet: boolean): StageLayout {
    const side = width > height && height < 520
    const emblemWidth = Math.floor(side
        ? Math.min(width * 0.45, (height - 64) * 1.3, 420)
        : Math.min(width - 48, isTablet ? 520 : 360))
    const numberHeight = emblemWidth * VIEW.height / VIEW.width
    const numberTop = emblemWidth * 0.32
    return { side, emblemWidth, emblemHeight: numberTop + numberHeight, numberTop, numberHeight }
}

export type CrownStar = { x: number, y: number, size: number, fromX: number, fromY: number, delay: number, color: string, twinkleDelay: number }

/** The 20 stars as an arc in two rows above the number. */
export function crownStars(layout: StageLayout, isTablet: boolean, windowHeight: number, random: () => number = seeded(20)): CrownStar[] {
    const { emblemWidth } = layout
    const cx = emblemWidth / 2
    const cy = emblemWidth * 0.34
    const rx = emblemWidth * 0.46
    const ry = emblemWidth * 0.30
    return Array.from({ length: STAR_COUNT }, (_, i) => {
        const angle = (200 + i * 140 / (STAR_COUNT - 1)) * Math.PI / 180
        const x = cx + rx * Math.cos(angle)
        const y = cy + (ry + (i % 2 ? emblemWidth * 0.05 : 0)) * Math.sin(angle)
        return {
            x,
            y,
            size: i % 2 === 0 ? (isTablet ? 20 : 16) : (isTablet ? 14 : 11),
            fromX: (cx - x) * 0.6,
            fromY: windowHeight * 0.5,
            delay: STARS_TIME.starStart + i * STARS_TIME.starStep,
            color: STAR_GOLD[i % 2]!,
            twinkleDelay: Math.round(random() * 1200),
        }
    })
}

export type StageEvent = { at: number, kind: "wave", count: number } | { at: number, kind: "peak" } | { at: number, kind: "crowned" }

/** What the JS side does and when: haptic ticks and the counter per wave, the sound at the peak, the end of the flight. */
export function stageEvents(reduceMotion: boolean): StageEvent[] {
    if (reduceMotion) return [{ at: 0, kind: "peak" }, { at: 0, kind: "crowned" }]
    const events: StageEvent[] = Array.from({ length: WAVES }, (_, k) => ({
        at: STARS_TIME.waveStart + k * STARS_TIME.waveStep,
        kind: "wave" as const,
        count: (k + 1) * DOTS_PER_WAVE,
    }))
    events.push({ at: STARS_TIME.peak, kind: "peak" })
    events.push({ at: STARS_TIME.starStart + (STAR_COUNT - 1) * STARS_TIME.starStep + STARS_TIME.starFlight, kind: "crowned" })
    return events
}
