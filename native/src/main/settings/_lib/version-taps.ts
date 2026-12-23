import type { Translate } from "@/lib/app-language"

// geschrieben nach: Android's build-number taps (Settings → About phone: "You are now N steps away…"), own design

/*
 * The secrets in Settings → About: ten taps on the version row let sakura petals fall; from the seventh tap a short notice
 * counts down ("3 more taps…") and a pause of more than two seconds starts the count again. Whoever keeps tapping without
 * a pause gets a hint at the twelfth tap, the countdown again from the seventeenth and the downloads thanks (thousand-stars.ts) at the
 * twentieth tap, after which the count starts over.
 */

export const SECRET_TAPS = 10
export const HINT_FROM_TAP = 7
export const STAR_TAPS = 20
export const STAR_NUDGE_TAP = 12
export const TAP_RESET_MS = 2000

export type TapState = { count: number, lastAt: number }
export const NO_TAPS: TapState = { count: 0, lastAt: 0 }

/**
 * `remaining`: taps still needed for the next secret (3, 2, 1), from the seventh tap on and again from the seventeenth;
 * `secret`: this was the tenth tap; `nudge`: this was the twelfth tap; `stars`: this was the twentieth tap.
 */
export type TapResult = { state: TapState, remaining: number | null, secret: boolean, nudge: boolean, stars: boolean }

export function versionTap(state: TapState, now: number): TapResult {
    const counting = state.count > 0 && now - state.lastAt <= TAP_RESET_MS
    const count = (counting ? state.count : 0) + 1
    if (count >= STAR_TAPS) return { state: NO_TAPS, remaining: null, secret: false, nudge: false, stars: true }
    const next = { count, lastAt: now }
    if (count === SECRET_TAPS) return { state: next, remaining: null, secret: true, nudge: false, stars: false }
    const remaining = count < SECRET_TAPS
        ? (count >= HINT_FROM_TAP ? SECRET_TAPS - count : null)
        : (STAR_TAPS - count <= 3 ? STAR_TAPS - count : null)
    return { state: next, remaining, secret: false, nudge: count === STAR_NUDGE_TAP, stars: false }
}

export function tapHint(remaining: number, t: Translate): string {
    return remaining === 1 ? t("1 more tap…", "Noch 1 Tipp …") : t(`${remaining} more taps…`, `Noch ${remaining} Tipps …`)
}

export function secretMessage(t: Translate): string {
    return t("You found the secret. Enjoy your next episode 🌸", "Geheimnis gefunden. Viel Spaß bei der nächsten Folge 🌸")
}

export function starNudge(t: Translate): string {
    return t("The petals are only the beginning…", "Die Blüten sind erst der Anfang …")
}

/** The secret's message as the card shows it: the first sentence above the second, without the emoji (a drawn blossom sits on the card). */
export function secretLines(message: string): { title: string, note: string | null } {
    const text = message.replace(/\s*🌸\s*$/u, "")
    const parts = /^(.+?[.。])\s*(\S.*)$/u.exec(text)
    return parts ? { title: parts[1]!, note: parts[2]! } : { title: text, note: null }
}

/*
 * The scene (sakura-burst.tsx), all of it a function of one clock in ms: a branch grows in from the top right corner and
 * its blossoms open while the first petals fall, a gust swings the branch, tears petals off and carries the rest across
 * the page, then they float down until the layer fades. The functions marked as worklets run on the UI thread.
 */

/** How long the scene lasts, its fade out included (ms); after it the layer goes. */
export const SAKURA_MS = 7000
export const GUST_AT = 2000
export const GUST_MS = 1700

/** The branch is drawn on 320 × 240 units (sakura-art.ts) with its thick end at the right edge. */
export const BRANCH_VIEW = { width: 320, height: 240 } as const

/** The branch on the page (dp): most of a phone's width, on low windows no more than reaches past the middle. */
export function branchSize(width: number, height: number): { width: number, height: number } {
    const w = Math.floor(Math.min(width * 0.86, height * 0.6 * (BRANCH_VIEW.width / BRANCH_VIEW.height), 560))
    return { width: w, height: Math.round(w * (BRANCH_VIEW.height / BRANCH_VIEW.width)) }
}

/** Centre and size on the branch's units, turn (deg), how far it looks to the side (1 = straight at you) and when it opens (ms) */
export type Blossom = { x: number, y: number, size: number, turn: number, tilt: number, opens: number }

/** From the corner to the tips, the way the branch grows; the last one is open before the gust. */
export const BLOSSOMS: readonly Blossom[] = ([
    [292, 40, 44, 12, 0.86], [226, 58, 46, -20, 1], [258, 144, 54, 8, 0.94], [158, 24, 42, 30, 0.8], [206, 142, 40, -34, 0.76],
    [176, 156, 58, 18, 1], [146, 90, 56, -8, 0.96], [112, 106, 36, 40, 0.78], [52, 50, 48, -14, 0.92], [70, 172, 42, 26, 0.84],
    [24, 138, 50, -28, 1],
] as const).map(([x, y, size, turn, tilt]) => ({ x, y, size, turn, tilt, opens: Math.round(380 + (BRANCH_VIEW.width - x) * 2.2) }))

export type PetalDepth = "far" | "mid" | "near"

/**
 * Per depth: width (dp), fall per second (share of the page's height), how far the gust carries it (share of the page's
 * width) and how it is drawn. Far petals are small, pale and slow; near ones large, fast and out of focus.
 */
export const PETAL_LAYERS: Record<PetalDepth, { size: [number, number], fall: [number, number], carry: number, opacity: number }> = {
    far: { size: [9, 12], fall: [0.12, 0.16], carry: 0.5, opacity: 0.6 },
    mid: { size: [18, 25], fall: [0.17, 0.23], carry: 0.8, opacity: 1 },
    near: { size: [42, 56], fall: [0.27, 0.33], carry: 1.2, opacity: 0.8 },
}

export type Petal = {
    depth: PetalDepth
    /** where it is (left and top edge, dp) when it is born (ms on the scene's clock); it is not there before */
    born: number
    x: number
    y: number
    /** width (dp); the petal is a quarter taller than wide */
    size: number
    opacity: number
    /** which of the three pinks (sakura-burst.tsx) */
    tint: number
    /** dp per second down and sideways, the sway around that (dp) */
    fall: number
    drift: number
    sway: number
    /** the gust: how far it carries the petal to the left and lifts it on the way (dp) */
    carry: number
    lift: number
    /** start angle and turn per second (deg), where in its flutter it starts and how fast that is (radians) */
    rotate: number
    spin: number
    phase: number
    flutter: number
    /** how far out of sight it goes (dp) before it comes back in at the opposite edge, and how far apart those edges are */
    margin: number
    spanX: number
    spanY: number
}

/** 27 petals on a phone, up to 29 on a tablet: with the blossoms and the parts around them at most 45 moving views. */
export function petalCount(width: number): number {
    return Math.min(29, Math.max(26, Math.round(24 + width / 160)))
}

/** The petals for a page; `random` (0 ≤ r < 1) is Math.random in the app, a fixed sequence in tests. */
export function sakuraPetals(width: number, height: number, random: () => number = Math.random): Petal[] {
    const between = (min: number, max: number) => min + random() * (max - min)
    // on a low window the petals would crawl, on a tablet look like dust
    const fallHeight = Math.max(560, height)
    const scale = Math.min(1.4, Math.max(1, Math.min(width, height) / 480))
    const gustS = GUST_AT / 1000

    const petal = (depth: PetalDepth, place: (p: { size: number, fall: number, carry: number }) => { born: number, x: number, y: number }): Petal => {
        const layer = PETAL_LAYERS[depth]
        const size = between(...layer.size) * scale
        const fall = between(...layer.fall) * fallHeight
        const carry = layer.carry * width * between(0.9, 1.1)
        const margin = size * 1.6 + 8
        return {
            depth, size, fall, carry, margin, spanX: width + 2 * margin, spanY: height + 2 * margin, ...place({ size, fall, carry }),
            opacity: layer.opacity,
            tint: Math.floor(random() * 3),
            drift: between(-16, 6),
            sway: between(0.5, 1.1) * size + 6,
            lift: between(0.05, 0.12) * fallHeight,
            rotate: between(0, 360),
            spin: between(24, 70) * (random() < 0.5 ? -1 : 1),
            phase: between(0, 2 * Math.PI),
            flutter: between(1.6, 2.8),
        }
    }

    const torn = 7
    const near = 3
    const far = Math.round((petalCount(width) - torn - near) * 0.45)
    const mid = petalCount(width) - torn - near - far
    const out: Petal[] = []
    for (const [depth, count] of [["far", far], ["mid", mid], ["near", near]] as const) {
        // the first ones fall from above the page; the others wait right of it for the gust
        const early = depth === "near" ? 1 : Math.ceil(count * 0.3)
        for (let i = 0; i < count; i++) {
            const first = i < early
            // each in its own strip, so that they never clump
            const strip = first ? (i + random()) / early : (i - early + random()) / (count - early)
            out.push(petal(depth, ({ size, fall, carry }) => first
                ? { born: 0, x: width * (0.06 + strip * 0.9), y: -size * 1.4 - random() * fall * (gustS - 0.9) }
                // (their heights in steps of the golden ratio: neighbours lie far apart)
                : { born: 0, x: width * 1.04 + strip * 0.75 * Math.min(carry, width), y: height * (((out.length + random() * 0.5) * 0.618) % 1) - fall * gustS }))
        }
    }
    const branch = branchSize(width, height)
    const unit = branch.width / BRANCH_VIEW.width
    for (let i = 0; i < torn; i++) {
        const from = BLOSSOMS[(i * 2 + 1) % BLOSSOMS.length]!
        out.push(petal("mid", ({ size }) => ({
            born: Math.round(GUST_AT + 60 + i * 90),
            x: width - branch.width + from.x * unit - size / 2,
            y: from.y * unit - size / 2,
        })))
    }
    return out
}

/** How far the gust has carried everything (0 to 1): it comes up quickly and dies down slowly. */
export function gustTravel(t: number): number {
    "worklet"
    const p = Math.min(1, Math.max(0, (t - GUST_AT) / GUST_MS))
    const rest = 1 - p
    return 1 - rest * rest * rest * (1 + 3 * p)
}

/** The branch's angle around its corner (deg): it hardly moves, the gust pushes it up and it swings itself calm. */
export function branchSway(t: number): number {
    "worklet"
    const since = Math.max(0, t - GUST_AT)
    return 0.5 * Math.sin(t / 800) + 6 * Math.exp(-since / 1100) * Math.sin(since / 270)
}

/** `wide` and `tall`: how much of its width and height one sees while it tumbles (1 = straight at you) */
export type PetalPose = { x: number, y: number, rotate: number, wide: number, tall: number, opacity: number }

/**
 * Where a petal is at `t` ms: it falls, sways and tumbles, and the gust carries it left and lifts it for a moment. One that
 * has left the page on the left or at the bottom comes back in on the other side, so the page never runs empty.
 */
export function petalPose(petal: Petal, t: number): PetalPose {
    "worklet"
    const age = Math.max(0, t - petal.born) / 1000
    const carried = gustTravel(t) - gustTravel(petal.born)
    const lifted = Math.sin(Math.PI * carried)
    const beat = petal.phase + age * petal.flutter
    const x = petal.x + petal.drift * age + petal.sway * (Math.sin(beat) - Math.sin(petal.phase)) - petal.carry * carried
    const y = petal.y + petal.fall * age - petal.lift * lifted
    return {
        x: x + petal.spanX * Math.max(0, Math.ceil((-petal.margin - x) / petal.spanX)),
        y: y - petal.spanY * Math.max(0, Math.ceil((y + petal.margin) / petal.spanY) - 1),
        rotate: petal.rotate + petal.spin * age - 150 * carried,
        wide: 0.7 + 0.3 * Math.cos(beat),
        tall: 0.8 + 0.2 * Math.sin(beat * 1.3 + 1),
        opacity: petal.opacity * Math.min(1, age / 0.18),
    }
}
