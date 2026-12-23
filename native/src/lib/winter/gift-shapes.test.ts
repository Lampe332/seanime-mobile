// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { GIFT, GIFT_PICTURES, giftHeight, giftWidth, peel, placePicture, silk, stripBounds } from "./gift-shapes"

const FOLDER = join(__dirname, "../../../assets/images/gift")

describe("strips", () => {
    it.each([[250, 1], [250, 2.625], [213, 3], [320, 1.5], [187, 3.5]])("cover a %d dp parcel without gap or overlap at %d pixels per dp", (width, ratio) => {
        const strips = Array.from({ length: GIFT.strips }, (_, i) => stripBounds(i, width, ratio))
        expect(strips[0].top).toBe(0)
        strips.slice(1).forEach((s, i) => expect(s.top).toBeCloseTo(strips[i].top + strips[i].height, 6))
        expect(strips[3].top + strips[3].height).toBeCloseTo(giftHeight(width), 0)
        strips.forEach(s => expect(s.top * ratio - Math.round(s.top * ratio)).toBeCloseTo(0, 6))
    })
})

describe("giftWidth", () => {
    it("is 250 on a phone, 320 on a tablet, never under 180", () => {
        expect(giftWidth(412, 915)).toBe(250)
        expect(giftWidth(1280, 800)).toBeLessThanOrEqual(320)
        expect(giftWidth(800, 1280)).toBe(320)
        expect(giftWidth(915, 412)).toBe(180)
    })
})

describe("placePicture", () => {
    it("puts the point of the picture where it is asked for, at every size", () => {
        for (const width of [180, 250, 320]) {
            const k = width / GIFT.width, f = placePicture("bow", width, width / 2, GIFT.knot * k)
            expect(f.left + GIFT_PICTURES.bow.x * k).toBeCloseTo(width / 2, 6)
            expect(f.top + GIFT_PICTURES.bow.y * k).toBeCloseTo(GIFT.knot * k, 6)
        }
    })
})

describe("peel", () => {
    it("keeps the loose end under the finger and the fold half way", () => {
        const p = peel(180, 250)
        expect(p.fold).toBe(90)
        expect(p.sheet + GIFT_PICTURES.flap.x).toBe(180)
        expect(p.roll + GIFT_PICTURES.fold.x).toBe(90)
    })
    it("stays inside the strip", () => {
        expect(peel(-20, 250).fold).toBe(0)
        expect(peel(900, 250).fold).toBe(250)
    })
})

it("mixes the silk from two accent steps", () => expect(silk([200, 100, 0], [100, 0, 100])).toBe("rgb(162,62,38)"))
it("keeps ice blue blue and gold golden", () => {
    const [r, g, b] = silk([151, 195, 216], [52, 110, 139]).match(/\d+/g)!.map(Number)
    expect(b - r).toBeGreaterThan(95)
    expect(g).toBeGreaterThan(165)
    expect(Number(silk([230, 180, 85], [137, 96, 20]).match(/\d+/)![0])).toBeGreaterThan(205)
})

/** Width and height from the header of a WebP with transparency (VP8X) or without loss (VP8L) */
function webpSize(file: string) {
    const b = readFileSync(file), kind = b.toString("latin1", 12, 16)
    if (kind === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]
    if (kind === "VP8L") { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1] }
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
}

describe("pictures", () => {
    const files: Record<keyof typeof GIFT_PICTURES, string> = {
        paper: "paper", tear: "tear", flap: "flap", fold: "fold", bandAcross: "band-h-shade", bandDown: "band-v-shade", bow: "bow-shade", loose: "loose-shade",
        tag: "tag", slip: "slip", scrapFront: "scrap-1", scrapBack: "scrap-2", cap: "cap", ground: "ground-dark", lip: "lip-dark",
    }
    it.each(Object.entries(files))("%s has the proportions the app lays out", (name, file) => {
        const path = join(FOLDER, `${file}.webp`), p = GIFT_PICTURES[name as keyof typeof GIFT_PICTURES]
        expect(existsSync(path)).toBe(true)
        const [w, h] = webpSize(path)
        expect(Math.abs(w / h / (p.width / p.height) - 1)).toBeLessThan(.02)
    })
    it("weigh no more than 520 KB together", () => {
        const sum = readdirSync(FOLDER).filter(f => f.endsWith(".webp")).reduce((n, f) => n + statSync(join(FOLDER, f)).size, 0)
        expect(sum).toBeLessThan(520 * 1024)
    })
})
