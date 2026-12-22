import { describe, expect, it } from "vitest"
import {
    assSubtitlePos, barButtonHitSlop, barsHeight, barsSubtitleMargin, bottomPad, boxControlSizes, centreGap, centreRowWidth, controlSizes, headerPills, pictureArea,
    PILL_GAP, restingSubtitleMargin, SKIP_HEIGHT, skipPlace, SUB_MARGIN_Y, textRoom, topPad,
} from "./control-sizes"

describe("controlSizes", () => {
    it("uses the portrait values below 560dp", () => {
        expect(controlSizes(384)).toMatchObject({ button: 44, icon: 20, play: 60, seek: 48, centerGap: 20, padX: 6, padTop: 4, padBottom: 2, timeText: 12, track: 3, thumb: 12 })
    })

    it("uses media-core-controls.css's 560px tier on a landscape phone", () => {
        expect(controlSizes(560)).toMatchObject({ button: 44, icon: 22, play: 76, seek: 60, centerGap: 40, padX: 14, padTop: 10, padBottom: 6, timeText: 14, track: 4, thumb: 14 })
        expect(controlSizes(999)).toMatchObject({ padX: 14, timeText: 14 })
    })

    it("uses media-core-controls.css's 1000px tier on a tablet", () => {
        expect(controlSizes(1280)).toEqual({
            button: 48, icon: 24, play: 88, playIcon: 38, seek: 68, episode: 56, episodeIcon: 26, centerGap: 64, padX: 24, padTop: 14, padBottom: 8, timeText: 15, titleText: 15, track: 5, thumb: 16,
        })
    })
})

describe("bottomPad", () => {
    it("keeps at least 1.25rem under the tablet's time bar", () => {
        expect(bottomPad(1280, true, 0)).toBe(28)
        expect(bottomPad(1280, false, 48)).toBe(56)
    })

    it("keeps media-core-controls.css's max(1.25rem, inset) under the bar on a phone filling the screen", () => {
        // upright: --vc-pad-b .125rem + 1.25rem; landscape (560px tier): .375rem + 1.25rem
        expect(bottomPad(384, true, 0)).toBe(22)
        expect(bottomPad(823, true, 0)).toBe(26)
        expect(bottomPad(823, true, 48)).toBe(54)
    })

    it("sits on the system inset while the phone player does not fill the screen", () => {
        expect(bottomPad(384, false, 40)).toBe(42)
    })
})

describe("topPad", () => {
    it("is only --vc-pad-t while the player fills the screen (env top 0 in the old WebView)", () => {
        expect(topPad(823, true, 30)).toBe(10)
        expect(topPad(384, true, 30)).toBe(4)
        expect(topPad(1280, true, 0)).toBe(14)
    })

    it("stays under the system inset otherwise", () => {
        expect(topPad(384, false, 30)).toBe(34)
    })
})

describe("barButtonHitSlop", () => {
    it("makes every bar button a 48dp target, never less than the old 4dp slop", () => {
        for (const size of [36, 40, 44, 48, 56]) expect(size + barButtonHitSlop(size) * 2).toBeGreaterThanOrEqual(48)
        expect(barButtonHitSlop(44)).toBe(4)
        expect(barButtonHitSlop(36)).toBe(6)
        expect(barButtonHitSlop(56)).toBe(4)
    })
})

const VIDEO = 16 / 9
/** a subtitle block's top and bottom in dp from the frame's top: `lines` font sizes high over `margin` (720-line units) */
function block(height: number, picture: { height: number, strip: number }, margin: number, font: number) {
    const unit = picture.height / 720
    const bottom = height - picture.strip - margin * unit
    return { top: bottom - 2.1 * font * unit, bottom }
}

describe("pictureArea", () => {
    it("is the video inside the black strips", () => {
        expect(pictureArea({ width: 915, height: 412, aspect: VIDEO, fit: "contain" })).toEqual({ height: 412, strip: 0 })
        const upright = pictureArea({ width: 412, height: 915, aspect: VIDEO, fit: "contain" })
        expect(upright.height).toBeCloseTo(231.75)
        expect(upright.strip).toBeCloseTo(341.6, 1)
        expect(pictureArea({ width: 1280, height: 800, aspect: VIDEO, fit: "contain" })).toEqual({ height: 720, strip: 40 })
    })

    it("has no strip when zoomed or stretched", () => {
        expect(pictureArea({ width: 1280, height: 800, aspect: VIDEO, fit: "cover" })).toEqual({ height: 720, strip: 0 })
        expect(pictureArea({ width: 1280, height: 800, aspect: VIDEO, fit: "fill" })).toEqual({ height: 800, strip: 0 })
        expect(pictureArea({ width: 0, height: 0, aspect: VIDEO, fit: "contain" })).toEqual({ height: 0, strip: 0 })
    })
})

describe("the subtitles' height", () => {
    it("stands low in the picture and moves 2 % of it a step", () => {
        expect(restingSubtitleMargin(0)).toBe(SUB_MARGIN_Y)
        expect(restingSubtitleMargin(-2)).toBeCloseTo(5.2)
        expect(restingSubtitleMargin(5)).toBeCloseTo(106)
    })

    it("goes over the row while a landscape phone shows its bars, under the play button", () => {
        const picture = pictureArea({ width: 915, height: 412, aspect: VIDEO, fit: "contain" })
        const bars = barsHeight(915, true, 0)
        const margin = barsSubtitleMargin({ picture, resting: SUB_MARGIN_Y, bars, fontSize: 43.2 })
        const lines = block(412, picture, margin, 43.2)
        expect(lines.bottom).toBeLessThanOrEqual(412 - bars - 7)
        expect(lines.bottom).toBeGreaterThan(412 - bars - 9)
        expect(lines.top).toBeGreaterThan(206 + controlSizes(915).play / 2)
    })

    it("does not move while an upright phone or tablet shows its bars: they stand under the picture", () => {
        for (const [width, height] of [[412, 915], [360, 780], [800, 1280]]) {
            const picture = pictureArea({ width, height, aspect: VIDEO, fit: "contain" })
            expect(barsSubtitleMargin({ picture, resting: SUB_MARGIN_Y, bars: barsHeight(width, true, 0), fontSize: 43.2 })).toBe(SUB_MARGIN_Y)
        }
    })

    it("fits between the play button and the time on the card", () => {
        for (const [width, height, font] of [[396, 223, 50.4], [345, 194, 43.2]]) {
            const picture = pictureArea({ width, height, aspect: width / height, fit: "contain" })
            const play = boxControlSizes(width, height).play
            const bars = barsHeight(width, false, 0)
            const lines = block(height, picture, barsSubtitleMargin({ picture, resting: SUB_MARGIN_Y, bars, play, fontSize: font }), font)
            expect(lines.top).toBeGreaterThanOrEqual(height / 2 + play / 2)
            expect(lines.bottom).toBeLessThanOrEqual(height - bars)
        }
    })

    it("goes just over the row on a tablet, whose strip holds part of it", () => {
        const picture = pictureArea({ width: 1280, height: 800, aspect: VIDEO, fit: "contain" })
        const bars = barsHeight(1280, true, 0)
        const margin = barsSubtitleMargin({ picture, resting: SUB_MARGIN_Y, bars, fontSize: 36 })
        expect(margin).toBe(44)
        expect(block(800, picture, margin, 36).bottom).toBe(800 - bars - 8)
    })

    it("never lowers a line the setting put higher, and needs a size", () => {
        const picture = pictureArea({ width: 1280, height: 800, aspect: VIDEO, fit: "contain" })
        expect(barsSubtitleMargin({ picture, resting: 106, bars: 76, fontSize: 36 })).toBe(106)
        expect(barsSubtitleMargin({ picture: { height: 0, strip: 0 }, resting: 34, bars: 76, fontSize: 36 })).toBe(34)
    })

    it("is mpv's sub-pos for an ASS track: 100 at rest, 2 % a step", () => {
        expect(assSubtitlePos(SUB_MARGIN_Y)).toBe(100)
        expect(assSubtitlePos(restingSubtitleMargin(1))).toBe(98)
        expect(assSubtitlePos(restingSubtitleMargin(5))).toBe(90)
        expect(assSubtitlePos(restingSubtitleMargin(-2))).toBe(104)
        expect(assSubtitlePos(restingSubtitleMargin(5), 0.9)).toBe(91)
    })
})

// the player's sizes the rules must hold for: small and usual phones both ways, S22, tablet both ways
const SCREENS = [[320, 640], [360, 780], [412, 915], [640, 320], [640, 360], [780, 360], [915, 412], [800, 1280], [1280, 800]]
/** "Very large" captions in mpv's 720-line units */
const VERY_LARGE = 50.4

/** the bars of a fullscreen player as player-screen lays them out (no system insets) */
function fullscreen(width: number, height: number) {
    const sizes = controlSizes(width)
    const ownRow = width < 560
    const picture = pictureArea({ width, height, aspect: VIDEO, fit: "contain" })
    const top = topPad(width, true, 0) + sizes.button + (ownRow ? 8 + 36 : 0)
    return { sizes, bars: barsHeight(width, true, 0), top, picture }
}

describe("centre row with the episode buttons", () => {
    it("fits every screen with room to touch between the buttons", () => {
        for (const [width] of SCREENS) {
            const sizes = controlSizes(width)
            const gap = centreGap(sizes, true, width)
            expect(gap).toBeGreaterThanOrEqual(12)
            expect(gap).toBeLessThanOrEqual(sizes.centerGap)
            expect(centreRowWidth(sizes, true, gap)).toBeLessThanOrEqual(width - sizes.padX * 2)
        }
    })

    it("fits the card on a narrow phone", () => {
        for (const width of [288, 328, 380]) {
            const sizes = boxControlSizes(width, width * 9 / 16)
            expect(centreRowWidth(sizes, true, centreGap(sizes, true, width))).toBeLessThanOrEqual(width - sizes.padX * 2)
        }
    })

    it("keeps the usual gap without episode buttons", () => {
        expect(centreGap(controlSizes(412), false, 412)).toBe(controlSizes(412).centerGap)
    })

    it("moves closer together beside the skip button", () => {
        const sizes = controlSizes(780)
        const side = sizes.padX + 188
        const gap = centreGap(sizes, true, 780, side)
        expect(gap).toBeLessThan(sizes.centerGap)
        expect(390 + centreRowWidth(sizes, true, gap) / 2).toBeLessThanOrEqual(780 - side)
    })
})

describe("headerPills", () => {
    const words: Record<string, [string, string, string]> = {
        de: ["Untertitel & Ton", "Qualität", "Einstellungen"],
        fr: ["Sous-titres et audio", "Qualité", "Paramètres"],
        ru: ["Субтитры и звук", "Качество", "Настройки"],
        ja: ["字幕と音声", "画質", "設定"],
    }
    const used = (texts: { languages: string | null, quality: string | null, speed: string | null, settings: string | null }, step: Record<string, boolean>, scale = 1) =>
        Object.entries(texts).reduce((sum, [name, text]) => text === null ? sum
            : sum + PILL_GAP + 40 + (name === "speed" || step[name] ? 6 + textRoom(text, 13, scale) : 0), 0)

    it("stays inside the row in every size and language, the title keeps its place", () => {
        for (const [languages, quality, settings] of Object.values(words)) {
            for (const scale of [1, 1.3]) {
                for (const width of [560, 640, 780, 915, 1280]) {
                    const sizes = controlSizes(width)
                    const texts = { languages, quality, speed: "1.25x", settings }
                    const room = width - sizes.padX * 2 - sizes.button - PILL_GAP
                    expect(used(texts, headerPills({ room, title: true, texts, fontScale: scale }), scale)).toBeLessThanOrEqual(room - 110)
                }
                for (const width of [320, 360, 412]) {
                    const texts = { languages, quality, speed: "1.25x", settings: null }
                    const room = width - controlSizes(width).padX * 2 - 4 + PILL_GAP
                    expect(used(texts, headerPills({ room, title: false, texts, fontScale: scale }), scale)).toBeLessThanOrEqual(room)
                    const card = { languages, quality: null, speed: null, settings }
                    const cardRoom = width - 32 - controlSizes(width).padX * 2 - 44 - PILL_GAP
                    expect(used(card, headerPills({ room: cardRoom, title: false, texts: card, fontScale: scale }), scale)).toBeLessThanOrEqual(cardRoom)
                }
            }
        }
    })

    it("shows every word on a wide screen, the settings lose theirs first", () => {
        const texts = { languages: words.de[0], quality: "1080p", speed: "1x", settings: words.de[2] }
        expect(headerPills({ room: 835, title: true, texts })).toEqual({ settings: true, languages: true, quality: true })
        expect(headerPills({ room: 560, title: true, texts })).toEqual({ settings: false, languages: true, quality: true })
        expect(headerPills({ room: 200, title: false, texts })).toMatchObject({ settings: false, languages: false })
    })
})

describe("skip button's place", () => {
    const long = textRoom("Opening überspringen", 14) + 34
    const short = textRoom("Überspringen", 14) + 34
    const placeOn = (width: number, height: number, font: number) => {
        const { sizes, bars, top, picture } = fullscreen(width, height)
        const side = height > width || width >= 1000 ? 0 : sizes.padX + long
        const row = centreRowWidth(sizes, true, centreGap(sizes, true, width, side))
        const margin = barsSubtitleMargin({ picture, resting: SUB_MARGIN_Y, bars, fontSize: font })
        const centreBottom = height / 2 + sizes.play / 2
        const place = skipPlace({ width, height, right: sizes.padX, bars, picture, margin, fontSize: font, row, centreBottom, long, short })
        const y = place.top ?? height - (place.bottom ?? 0) - SKIP_HEIGHT
        return { place, y, sizes, bars, top, row, centreBottom, lines: block(height, picture, margin, font), left: width - sizes.padX - (place.short ? short : long) }
    }

    it("never lies on the subtitles, the centre row or the bars", () => {
        for (const [width, height] of SCREENS) {
            for (const font of [43.2, VERY_LARGE]) {
                const { y, bars, top, row, centreBottom, lines, left } = placeOn(width, height, font)
                expect(y).toBeGreaterThanOrEqual(top)
                expect(y + SKIP_HEIGHT).toBeLessThanOrEqual(height - bars)
                expect(y + SKIP_HEIGHT <= lines.top || y >= lines.bottom).toBe(true)
                expect(y >= centreBottom || left >= (width + row) / 2).toBe(true)
            }
        }
    })

    it("stands under the picture upright and beside the centre row in landscape", () => {
        expect(placeOn(412, 915, 43.2).y).toBe(Math.ceil(915 / 2 + 412 / VIDEO / 2) + 16)
        expect(placeOn(800, 1280, 36).y).toBe(881)
        const landscape = placeOn(915, 412, 43.2)
        expect(landscape.y).toBeGreaterThan(220)
        expect(landscape.place.short).toBe(false)
    })
})
