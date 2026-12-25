import { describe, expect, it } from "vitest"
import {
    BLOSSOMS,
    branchSize,
    branchSway,
    GUST_AT,
    GUST_MS,
    gustTravel,
    NO_TAPS,
    PETAL_LAYERS,
    petalCount,
    petalPose,
    SAKURA_MS,
    sakuraPetals,
    secretLines,
    secretMessage,
    starNudge,
    tapHint,
    type TapResult,
    TAP_RESET_MS,
    versionTap,
} from "./version-taps"

const en = (a: string) => a
const de = (_: string, b: string) => b

/** `count` taps 300ms apart, from a fresh start */
function tapTimes(count: number, start = 1_000): TapResult[] {
    const results: TapResult[] = []
    let state = NO_TAPS
    for (let i = 0; i < count; i++) {
        const result = versionTap(state, start + i * 300)
        results.push(result)
        state = result.state
    }
    return results
}

describe("version taps", () => {
    it("stays quiet for six taps, then counts down 3, 2, 1, and the tenth is the secret", () => {
        const results = tapTimes(10)
        expect(results.slice(0, 6).map(r => r.remaining)).toEqual([null, null, null, null, null, null])
        expect(results.slice(6, 9).map(r => r.remaining)).toEqual([3, 2, 1])
        expect(results.slice(0, 9).every(r => !r.secret)).toBe(true)
        expect(results[9]).toEqual({ state: { count: 10, lastAt: 1_000 + 9 * 300 }, remaining: null, secret: true, nudge: false, stars: false })
    })

    it("starts over after a pause longer than two seconds", () => {
        const eight = tapTimes(8)
        const last = eight[7]!.state
        expect(last.count).toBe(8)
        expect(versionTap(last, last.lastAt + TAP_RESET_MS).state.count).toBe(9)
        const late = versionTap(last, last.lastAt + TAP_RESET_MS + 1)
        expect(late.state.count).toBe(1)
        expect(late.remaining).toBeNull()
    })

    it("works again after the secret: a pause, then ten more taps give the secret again", () => {
        const first = tapTimes(10)
        let state = first[9]!.state
        const pauseStart = state.lastAt + TAP_RESET_MS + 1
        let secrets = 0
        for (let i = 0; i < 10; i++) {
            const result = versionTap(state, pauseStart + i * 300)
            state = result.state
            if (result.secret) secrets++
        }
        expect(secrets).toBe(1)
    })

    it("keeps counting after the secret: 20 taps in a row", () => {
        const results = tapTimes(20)
        const at = (pick: (r: TapResult) => boolean) => results.map((r, i) => (pick(r) ? i + 1 : 0)).filter(Boolean)
        expect(at(r => r.nudge)).toEqual([12])
        expect(at(r => r.secret)).toEqual([10])
        expect(at(r => r.stars)).toEqual([20])
        expect(results.slice(10, 16).map(r => r.remaining)).toEqual([null, null, null, null, null, null])
        expect(results.slice(16, 19).map(r => r.remaining)).toEqual([3, 2, 1])
        expect(results[19]).toEqual({ state: NO_TAPS, remaining: null, secret: false, nudge: false, stars: true })
    })

    it("starts over after a pause following the 15th tap", () => {
        const fifteen = tapTimes(15)
        const last = fifteen[14]!.state
        expect(last.count).toBe(15)
        const late = versionTap(last, last.lastAt + TAP_RESET_MS + 1)
        expect(late.state.count).toBe(1)
        expect(late).toMatchObject({ remaining: null, secret: false, nudge: false, stars: false })
    })

    it("begins again after the stars: ten more taps give the secret, twenty more the stars", () => {
        let state = tapTimes(20)[19]!.state
        let now = 100_000
        const run = (taps: number) => {
            const out: TapResult[] = []
            for (let i = 0; i < taps; i++) {
                const result = versionTap(state, now)
                now += 300
                state = result.state
                out.push(result)
            }
            return out
        }
        const ten = run(10)
        expect(ten.filter(r => r.secret)).toHaveLength(1)
        expect(ten[9]!.secret).toBe(true)
        state = NO_TAPS
        const twenty = run(20)
        expect(twenty.filter(r => r.stars)).toHaveLength(1)
        expect(twenty[19]!.stars).toBe(true)
    })

    it("says how many taps are left, in both languages", () => {
        expect(tapHint(3, en)).toBe("3 more taps…")
        expect(tapHint(2, en)).toBe("2 more taps…")
        expect(tapHint(1, en)).toBe("1 more tap…")
        expect(tapHint(3, de)).toBe("Noch 3 Tipps …")
        expect(tapHint(1, de)).toBe("Noch 1 Tipp …")
        expect(secretMessage(en)).toBe("You found the secret. Enjoy your next episode 🌸")
        expect(secretMessage(de)).toBe("Geheimnis gefunden. Viel Spaß bei der nächsten Folge 🌸")
        expect(starNudge(en)).toBe("The petals are only the beginning…")
        expect(starNudge(de)).toBe("Die Blüten sind erst der Anfang …")
    })
})

describe("the secret's card", () => {
    it("puts the first sentence above the second and leaves the emoji to the drawn blossom", () => {
        expect(secretLines(secretMessage(en))).toEqual({ title: "You found the secret.", note: "Enjoy your next episode" })
        expect(secretLines(secretMessage(de))).toEqual({ title: "Geheimnis gefunden.", note: "Viel Spaß bei der nächsten Folge" })
        expect(secretLines("隠し要素を見つけました。次のエピソードもお楽しみください 🌸"))
            .toEqual({ title: "隠し要素を見つけました。", note: "次のエピソードもお楽しみください" })
    })

    it("keeps a message of one sentence in one line", () => {
        expect(secretLines("你发现了彩蛋，祝你下一集看得开心 🌸")).toEqual({ title: "你发现了彩蛋，祝你下一集看得开心", note: null })
    })
})

describe("sakura petals", () => {
    const PAGES = [[412, 915], [915, 412], [800, 1280], [1280, 800]] as const
    const seeded = (seed = 7) => () => {
        seed = (seed * 16807) % 2147483647
        return (seed - 1) / 2147483646
    }
    const onPage = (width: number, height: number, t: number) => sakuraPetals(width, height, seeded()).filter(p => {
        const { x, y, opacity } = petalPose(p, t)
        return opacity > 0 && x > -p.size && x < width && y > -p.size && y < height
    })

    it("moves at most 45 views at once: petals, blossoms and the five parts around them", () => {
        for (const [width] of PAGES) expect(petalCount(width) + BLOSSOMS.length + 5).toBeLessThanOrEqual(45)
        expect(petalCount(412)).toBeGreaterThanOrEqual(25)
    })

    it("draws three depths: the far ones small, pale and slow, the near ones large and fast", () => {
        for (const [width, height] of PAGES) {
            const petals = sakuraPetals(width, height, seeded())
            expect(petals).toHaveLength(petalCount(width))
            const of = (depth: keyof typeof PETAL_LAYERS) => petals.filter(p => p.depth === depth)
            const most = (list: number[]) => Math.max(...list), least = (list: number[]) => Math.min(...list)
            expect(most(of("far").map(p => p.size))).toBeLessThan(least(of("mid").map(p => p.size)))
            expect(most(of("mid").map(p => p.size))).toBeLessThan(least(of("near").map(p => p.size)))
            expect(most(of("far").map(p => p.fall))).toBeLessThan(least(of("near").map(p => p.fall)))
            expect(most(of("far").map(p => p.opacity))).toBeLessThan(least(of("mid").map(p => p.opacity)))
        }
    })

    it("lets a few fall first, fills the page with the gust and keeps petals on it until the end", () => {
        for (const [width, height] of PAGES) {
            expect(onPage(width, height, 0)).toHaveLength(0)
            expect(onPage(width, height, GUST_AT - 100).length).toBeGreaterThanOrEqual(3)
            expect(onPage(width, height, GUST_AT + GUST_MS * 0.6).length).toBeGreaterThanOrEqual(18)
            expect(onPage(width, height, SAKURA_MS - 800).length).toBeGreaterThanOrEqual(18)
        }
    })

    it("tears the last petals off the branch, only once the wind blows", () => {
        const torn = sakuraPetals(412, 915, seeded()).filter(p => p.born > 0)
        expect(torn.length).toBeGreaterThanOrEqual(4)
        const branch = branchSize(412, 915)
        for (const p of torn) {
            expect(p.born).toBeGreaterThanOrEqual(GUST_AT)
            expect(petalPose(p, p.born - 1).opacity).toBe(0)
            expect(p.x).toBeGreaterThanOrEqual(412 - branch.width - p.size)
            expect(p.y).toBeLessThanOrEqual(branch.height)
        }
    })

    it("spreads them over the whole page once the wind is through, not into one corner", () => {
        for (const [width, height] of PAGES) {
            const poses = onPage(width, height, GUST_AT + GUST_MS).map(p => petalPose(p, GUST_AT + GUST_MS))
            for (const side of [
                poses.filter(p => p.x < width / 2), poses.filter(p => p.x >= width / 2),
                poses.filter(p => p.y < height / 2), poses.filter(p => p.y >= height / 2),
            ]) expect(side.length).toBeGreaterThanOrEqual(5)
        }
    })

    it("never shows a petal as a bare line and never mirrors it", () => {
        for (const p of sakuraPetals(412, 915, seeded())) {
            for (let t = 0; t <= SAKURA_MS; t += 50) {
                const { wide, tall } = petalPose(p, t)
                for (const side of [wide, tall]) {
                    expect(side).toBeGreaterThanOrEqual(0.35)
                    expect(side).toBeLessThanOrEqual(1)
                }
            }
        }
    })

    it("moves without a jump, except from one edge to the other where nobody sees it", () => {
        const seen = (p: { x: number, y: number }, size: number) => p.x > -size * 1.5 && p.x < 412 + size * 0.3 && p.y > -size * 1.5 && p.y < 915 + size * 0.3
        for (const p of sakuraPetals(412, 915, seeded())) {
            for (let t = p.born; t < SAKURA_MS; t += 16) {
                const a = petalPose(p, t), b = petalPose(p, t + 16)
                if (Math.hypot(b.x - a.x, b.y - a.y) < 26) continue
                // it was going out of sight anyway, and it lands out of sight
                expect(seen(b, p.size)).toBe(false)
                expect(!seen(a, p.size) || a.x < 26 - p.size || a.y > 915 - 26).toBe(true)
            }
        }
    })

    it("uses the edges of the random range safely", () => {
        for (const edge of [0, 0.999999]) {
            for (const p of sakuraPetals(412, 915, () => edge)) {
                expect(Object.values(petalPose(p, 3000)).every(Number.isFinite)).toBe(true)
                expect([0, 1, 2]).toContain(p.tint)
            }
        }
    })
})

describe("the branch and its wind", () => {
    it("blows once, from standing still to standing still", () => {
        expect(gustTravel(0)).toBe(0)
        expect(gustTravel(GUST_AT)).toBe(0)
        expect(gustTravel(GUST_AT + GUST_MS)).toBe(1)
        expect(gustTravel(SAKURA_MS)).toBe(1)
        for (let t = GUST_AT; t < GUST_AT + GUST_MS; t += 50) expect(gustTravel(t + 50)).toBeGreaterThan(gustTravel(t))
    })

    it("lets the branch swing in the gust and calm down again", () => {
        const swing = (from: number, to: number) => {
            let most = 0
            for (let t = from; t <= to; t += 20) most = Math.max(most, Math.abs(branchSway(t)))
            return most
        }
        expect(swing(0, GUST_AT)).toBeLessThan(1)
        expect(swing(GUST_AT, GUST_AT + GUST_MS)).toBeGreaterThan(2.5)
        expect(swing(SAKURA_MS - 1000, SAKURA_MS)).toBeLessThan(1.2)
    })

    it("leaves the middle of the page to the card and keeps its shape", () => {
        for (const [width, height] of [[412, 915], [915, 412], [800, 1280], [1280, 800], [360, 640]] as const) {
            const branch = branchSize(width, height)
            expect(branch.width / branch.height).toBeCloseTo(4 / 3, 1)
            expect(branch.width).toBeLessThanOrEqual(width * 0.86)
            expect(branch.height).toBeLessThanOrEqual(height * 0.62)
        }
    })
})
