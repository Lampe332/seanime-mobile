import { describe, expect, it } from "vitest"
import {
    barButtonHitSlop, barsSubtitleMarginY, BOX_BAR_FADE, bottomPad, boxControlSizes, boxSubtitleMarginY, centreGap, centreLift, centreRowWidth, controlSizes, pillLayout,
    skipPlace, skipSubtitleMarginY, SUB_MARGIN_Y, textRoom, TIME_BAR_ROW, topPad,
} from "./control-sizes"

describe("boxSubtitleMarginY", () => {
    it("lifts the subtitle over the box's whole bottom bar (E-F3)", () => {
        for (const [width, height] of [[960, 540], [1200, 675]]) {
            const bar = BOX_BAR_FADE + boxControlSizes(width, height).button + 44 + bottomPad(width, false, 0)
            const margin = boxSubtitleMarginY(width, height)
            // the subtitle's bottom edge (in dp) is at or over the bar's top
            expect(margin / 720 * height).toBeGreaterThanOrEqual(Math.min(bar, height / 2) - 1)
            expect(margin).toBeGreaterThan(SUB_MARGIN_Y)
            expect(margin).toBeLessThanOrEqual(360)
        }
    })

    it("keeps a phone's subtitle low, over the time bar and under the centre buttons (P10)", () => {
        for (const [width, height] of [[328, 184], [380, 214]]) {
            const margin = boxSubtitleMarginY(width, height)
            const bottom = margin / 720 * height
            const timeBar = TIME_BAR_ROW + bottomPad(width, false, 0)
            expect(bottom).toBeGreaterThanOrEqual(timeBar - 1)
            expect(bottom).toBeLessThanOrEqual(timeBar + 1)
            // the centre buttons end over the bottom bar (player-screen: centre area ends bottomBarHeight - BOX_BAR_FADE up)
            const bottomBar = boxControlSizes(width, height).button + timeBar
            const sizes = boxControlSizes(width, height)
            const topBar = sizes.padTop + sizes.button + BOX_BAR_FADE
            const centreBottom = (topBar + height - bottomBar) / 2 + sizes.play / 2
            // room under the play button for two lines of mpv's default 55/720 font
            expect(height - bottom - centreBottom).toBeGreaterThanOrEqual(2 * 55 / 720 * height - 2)
        }
    })

    it("keeps the fullscreen margin without a size", () => {
        expect(boxSubtitleMarginY(400, 0)).toBe(SUB_MARGIN_Y)
    })
})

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

describe("subtitles over the shown bars (PL1)", () => {
    it("lifts the line over the bottom bar in fullscreen, at most 40 % up, never under the resting margin", async () => {
        const { barsSubtitleMarginY, SUB_MARGIN_Y } = await import("./control-sizes")
        expect(barsSubtitleMarginY(400, 120)).toBe(Math.round((128 / 400) * 720))
        expect(barsSubtitleMarginY(200, 190)).toBe(Math.round(0.4 * 720))
        expect(barsSubtitleMarginY(2000, 10)).toBe(SUB_MARGIN_Y)
        expect(barsSubtitleMarginY(0, 120)).toBe(SUB_MARGIN_Y)
    })
})

describe("the box's subtitle with its bars shown (PL4)", () => {
    it("goes over the time row too: phone's compact box and the tablet's box", async () => {
        const { boxBarsSubtitleMarginY, barsSubtitleMarginY } = await import("./control-sizes")
        // S22 upright: a 412 x 232 box, its bar 36 + 44 + room; the time text sat in the line
        const phone = boxControlSizes(412, 232).button + TIME_BAR_ROW + bottomPad(412, false, 0)
        expect(boxBarsSubtitleMarginY(412, 232, phone)).toBeGreaterThan(boxSubtitleMarginY(412, 232))
        expect(boxBarsSubtitleMarginY(412, 232, phone) / 720 * 232).toBeGreaterThanOrEqual(phone)
        // Pixel Tablet's box: never under the resting margin, and over the whole bar with room
        const tablet = boxControlSizes(1100, 620).button + TIME_BAR_ROW + bottomPad(1100, false, 0)
        expect(boxBarsSubtitleMarginY(1100, 620, tablet)).toBeGreaterThanOrEqual(boxSubtitleMarginY(1100, 620))
        expect(boxBarsSubtitleMarginY(1100, 620, tablet)).toBeGreaterThanOrEqual(barsSubtitleMarginY(620, tablet))
    })
})

describe("large subtitles in the box with its bars shown", () => {
    // player-screen: the centre row stands in the middle between the top row and the bottom bar
    const centreBottom = (width: number, height: number, bars: number) => {
        const sizes = boxControlSizes(width, height)
        return (topPad(width, true, 0) + sizes.button + height - bars) / 2 + sizes.play / 2
    }
    const barsOf = (width: number, height: number) => boxControlSizes(width, height).button + TIME_BAR_ROW + bottomPad(width, false, 0)

    it("two lines at 'Extra large' stay under the play and seek buttons (S22's 412 x 232 box)", async () => {
        const { boxBarsSubtitleMarginY } = await import("./control-sizes")
        for (const [width, height] of [[412, 232], [380, 214]]) {
            const bars = barsOf(width, height)
            for (const size of [6.1, 7]) {
                const font = size * 7.2
                const margin = boxBarsSubtitleMarginY(width, height, bars, font)
                const top = height - (margin + 2.1 * font) / 720 * height
                expect(top).toBeGreaterThanOrEqual(centreBottom(width, height, bars) - 0.5)
                expect(margin).toBeGreaterThanOrEqual(boxSubtitleMarginY(width, height))
                expect(margin).toBeLessThan(boxBarsSubtitleMarginY(width, height, bars))
            }
        }
    })

    it("changes nothing at the normal size, for a track with its own style and in the tablet's box", async () => {
        const { boxBarsSubtitleMarginY } = await import("./control-sizes")
        const phone = boxBarsSubtitleMarginY(412, 232, barsOf(412, 232))
        expect(boxBarsSubtitleMarginY(412, 232, barsOf(412, 232), 5 * 7.2)).toBe(phone)
        expect(boxBarsSubtitleMarginY(412, 232, barsOf(412, 232), null)).toBe(phone)
        expect(boxBarsSubtitleMarginY(1100, 620, barsOf(1100, 620), 7 * 7.2)).toBe(boxBarsSubtitleMarginY(1100, 620, barsOf(1100, 620)))
    })

    it("never goes under the resting margin, however large the font", async () => {
        const { boxBarsSubtitleMarginY } = await import("./control-sizes")
        expect(boxBarsSubtitleMarginY(412, 232, barsOf(412, 232), 14 * 7.2)).toBe(boxSubtitleMarginY(412, 232))
    })
})

// the player's sizes the rules must hold for: small and usual phones both ways, S22, tablet both ways
const SCREENS = [[320, 640], [360, 780], [412, 915], [640, 320], [640, 360], [780, 360], [915, 412], [800, 1280], [1280, 800]]
/** "Very large" captions in mpv's 720-line units */
const VERY_LARGE = 50.4

/** the bars of a fullscreen player as player-screen lays them out (no system insets) */
function fullscreen(width: number, height: number) {
    const sizes = controlSizes(width)
    const ownRow = height > width && width < 560
    const bars = sizes.button + (ownRow ? TIME_BAR_ROW : 0) + TIME_BAR_ROW + bottomPad(width, true, 0)
    return { sizes, ownRow, bars, top: topPad(width, true, 0) + sizes.button }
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

describe("centre row over the raised subtitles in fullscreen", () => {
    it("clears two very large lines and stays under the top bar", () => {
        for (const [width, height] of SCREENS) {
            const { sizes, bars, top } = fullscreen(width, height)
            for (const font of [null, 28.8, 36, VERY_LARGE]) {
                const lift = centreLift({ height, top, bars, play: sizes.play, fontSize: font })
                const subTop = height - barsSubtitleMarginY(height, bars) / 720 * height - 2.1 * Math.max(36, font ?? 36) / 720 * height
                expect(lift).toBeGreaterThanOrEqual(0)
                expect(height / 2 + sizes.play / 2 - lift).toBeLessThanOrEqual(subTop)
                expect(height / 2 - sizes.play / 2 - lift).toBeGreaterThanOrEqual(top)
            }
        }
    })

    it("stays in the middle where there is room", () => {
        for (const [width, height] of [[360, 780], [412, 915], [1280, 800]]) {
            const { sizes, bars, top } = fullscreen(width, height)
            expect(centreLift({ height, top, bars, play: sizes.play, fontSize: VERY_LARGE })).toBe(0)
        }
    })
})

describe("pillLayout", () => {
    const german = { languages: "Sprachen", quality: "Qualität", speed: "1.00x" }
    const russian = { languages: "Языки и субтитры", quality: "Качество видео", speed: "1.00x" }

    it("names every button on a phone, upright in a row of its own", () => {
        for (const width of [320, 360, 412]) expect(pillLayout({ room: width - 12, texts: german })).toEqual({ labels: true, quality: true })
        for (const width of [780, 915, 1280]) expect(pillLayout({ room: width - 28 - 130 - 50, texts: german })).toEqual({ labels: true, quality: true })
    })

    it("drops the names first, then the quality", () => {
        expect(pillLayout({ room: 308, texts: russian })).toEqual({ labels: false, quality: true })
        expect(pillLayout({ room: 160, texts: russian })).toEqual({ labels: false, quality: false })
        expect(pillLayout({ room: 308, texts: { ...german, quality: null } })).toEqual({ labels: true, quality: false })
    })

    it("counts a large system font", () => {
        expect(pillLayout({ room: 308, texts: german, fontScale: 1.3 })).toEqual({ labels: false, quality: true })
    })
})

describe("skip button's place", () => {
    const long = textRoom("Opening überspringen", 14) + 34
    const short = textRoom("Überspringen", 14) + 34

    it("in fullscreen never lies on two raised subtitle lines, the centre row or the bars", () => {
        for (const [width, height] of SCREENS) {
            const { sizes, bars, top } = fullscreen(width, height)
            const upright = height > width
            const side = upright || width >= 1000 ? 0 : sizes.padX + long
            const row = centreRowWidth(sizes, true, centreGap(sizes, true, width, side))
            const lift = centreLift({ height, top, bars, play: sizes.play, fontSize: VERY_LARGE, skipUnder: upright })
            const place = skipPlace({ width, height, right: sizes.padX, bars, fontSize: VERY_LARGE, row, centreBottom: height / 2 - lift + sizes.play / 2, long, short })
            const subTop = barsSubtitleMarginY(height, bars) / 720 * height + 2.1 * VERY_LARGE / 720 * height
            expect(place.bottom).toBeGreaterThanOrEqual(subTop)
            expect(place.bottom + 48).toBeLessThanOrEqual(height - top)
            const left = width - sizes.padX - (place.short ? short : long)
            const under = height - place.bottom - 48 >= height / 2 - lift + sizes.play / 2
            expect(height / 2 - lift - sizes.play / 2).toBeGreaterThanOrEqual(top)
            expect(under || left >= width / 2 + row / 2).toBe(true)
        }
    })

    it("lifts the card's subtitle over the button", () => {
        for (const [width, height] of [[288, 162], [328, 184], [380, 214]]) {
            const margin = skipSubtitleMarginY(width, height, 86)
            expect(margin / 720 * height).toBeGreaterThanOrEqual(86)
            expect(margin / 720 * height + 2.1 * VERY_LARGE / 720 * height).toBeLessThanOrEqual(height)
        }
        // a tablet's card already keeps its subtitle above the bar
        expect(skipSubtitleMarginY(960, 540, 92)).toBe(boxSubtitleMarginY(960, 540))
    })
})
